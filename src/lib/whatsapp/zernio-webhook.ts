import { ConversationStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";
import { reportOutboundDelivery } from "@/lib/services/whatsapp-outbound";
import { processIncomingWhatsappForClinic } from "./flow";
import { getZernioMessage } from "./zernio-client";

// Solo validamos los campos que usamos; Zernio agrega campos nuevos seguido y no queremos rechazar
// eventos válidos por eso (`passthrough` implícito de zod: las claves extra se ignoran).
const zernioMessageSchema = z.object({
  /** Id de la plataforma (el `wamid` de Meta), el mismo que devuelve el envío. */
  id: z.string().min(1),
  accountId: z.string().min(1),
  conversationId: z.string().min(1),
  platform: z.string().optional(),
  direction: z.string().optional(),
  message: z.string().nullish(),
  attachments: z.array(z.object({ type: z.string().optional() })).nullish(),
  senderId: z.string().nullish(),
  senderName: z.string().nullish(),
  senderPhoneNumber: z.string().nullish(),
  sentVia: z.string().nullish(),
  sentAt: z.string().optional(),
  createdAt: z.string().optional(),
});

/** Sobre de los webhooks v2 de Zernio para los eventos `message.*`. */
export const zernioWebhookSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  data: z.object({
    object: zernioMessageSchema,
    conversation: z.object({ participantId: z.string().nullish() }).nullish(),
    metadata: z.object({ standby: z.boolean().optional() }).nullish(),
  }),
  /** El evento superó el tamaño máximo: `data.object` trae solo los ids. */
  dataTruncated: z.boolean().optional(),
  /** Muestra enviada desde Zernio para probar el webhook, con datos inventados. */
  test: z.boolean().optional(),
});

export type ZernioWebhookEvent = z.infer<typeof zernioWebhookSchema>;

export type ZernioWebhookOutcome =
  | { handled: false; reason: string }
  | { handled: true; clinicId: string; kind: "incoming" | "echo" | "delivery"; queuedReply?: boolean };

const ATTACHMENT_LABELS: Record<string, string> = {
  image: "una imagen",
  video: "un video",
  audio: "un audio",
  file: "un archivo",
  sticker: "un sticker",
};

type ZernioMessage = ZernioWebhookEvent["data"]["object"];

function describeIncomingText(message: ZernioMessage): string {
  const text = message.message?.trim();
  if (text) return text.slice(0, 3000);
  const type = message.attachments?.[0]?.type;
  return `[El cliente envió ${type ? ATTACHMENT_LABELS[type] ?? "un adjunto" : "un mensaje sin texto"}]`;
}

function toIsoDate(value: string | undefined): string {
  const parsed = value ? new Date(value) : new Date();
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

/**
 * Teléfono de quien escribe, en dígitos. WhatsApp puede identificar a la persona con un id propio
 * ("AR.1234...") en vez del número: ese id no es un teléfono y no sirve para buscar al cliente.
 */
function senderPhone(event: ZernioWebhookEvent, message: ZernioMessage): string | null {
  const candidates = [message.senderPhoneNumber, event.data.conversation?.participantId, message.senderId];
  const phone = candidates.find((value) => value && /^\+?[\d\s-]{6,}$/.test(value));
  return phone ? normalizePhone(phone) : null;
}

/** El mensaje del evento; si llegó recortado, lo lee completo de Zernio. */
async function fullMessage(event: ZernioWebhookEvent): Promise<ZernioMessage> {
  const message = event.data.object;
  if (!event.dataTruncated) return message;
  return zernioMessageSchema.parse(await getZernioMessage(message.accountId, message.conversationId, message.id));
}

/**
 * Procesa un evento de webhook de Zernio ya autenticado. Rutea por la cuenta de WhatsApp
 * (`data.object.accountId`) a la clínica que la tiene conectada; eventos de cuentas desconocidas o de
 * otras plataformas se ignoran sin error (Zernio reintentaría hasta 7 veces un no-2xx).
 */
export async function handleZernioWebhook(event: ZernioWebhookEvent): Promise<ZernioWebhookOutcome> {
  const prisma = getPrisma();
  if (event.test) return { handled: false, reason: "test_event" };
  const { id: messageId, accountId, conversationId, platform } = event.data.object;
  if (platform && platform !== "whatsapp") return { handled: false, reason: "not_whatsapp" };

  const clinic = await prisma.clinic.findUnique({ where: { zernioAccountId: accountId } });
  if (!clinic || clinic.status !== "APPROVED") return { handled: false, reason: "unknown_account" };

  if (event.type === "message.received") {
    // Meta Business Agent ya está contestando esta conversación: responder le quitaría el control.
    if (event.data.metadata?.standby) return { handled: false, reason: "standby" };
    const message = await fullMessage(event);
    if (message.direction && message.direction !== "incoming") return { handled: false, reason: "not_incoming" };
    const phone = senderPhone(event, message);
    if (!phone) return { handled: false, reason: "no_phone" };

    let response;
    try {
      response = await processIncomingWhatsappForClinic(
        clinic,
        {
          // Se deduplica por mensaje y no por evento: dos avisos del mismo mensaje cuentan una sola vez.
          eventId: messageId,
          phone,
          contactName: message.senderName?.slice(0, 120) || undefined,
          text: describeIncomingText(message),
          timestamp: toIsoDate(message.sentAt ?? message.createdAt),
        },
        { zernioConversationId: conversationId }
      );
    } catch (error) {
      // Liberamos la marca de deduplicación para que el reintento de Zernio vuelva a procesarlo.
      await prisma.webhookEvent
        .deleteMany({ where: { clinicId: clinic.id, externalEventId: messageId, processedAt: null } })
        .catch(() => undefined);
      throw error;
    }
    if (response.duplicate) return { handled: true, clinicId: clinic.id, kind: "incoming", queuedReply: false };
    return { handled: true, clinicId: clinic.id, kind: "incoming", queuedReply: Boolean(response.outboundMessageId) };
  }

  if (event.type === "message.sent") {
    // Mensajes que no salieron por Zernio: los que alguien del equipo escribió desde la app de WhatsApp
    // Business del teléfono (coexistencia). `sentVia` dice qué parte de Zernio lo envió; los del CRM traen
    // "api" y ya están registrados en la outbox. v2 no distingue acá las respuestas de Meta Business
    // Agent: también frenan al bot, que es lo correcto si otro ya está contestando.
    const message = await fullMessage(event);
    if (message.sentVia) return { handled: false, reason: "own_send" };
    const conversation = await prisma.whatsappConversation.findFirst({ where: { clinicId: clinic.id, zernioConversationId: conversationId } });
    if (!conversation) return { handled: false, reason: "unknown_conversation" };
    try {
      await prisma.$transaction([
        prisma.whatsappMessage.create({
          data: {
            clinicId: clinic.id,
            conversationId: conversation.id,
            direction: "OUTBOUND",
            content: message.message?.trim() || "[Mensaje enviado desde el teléfono]",
            externalMessageId: messageId,
            status: "SENT",
          },
        }),
        // Si alguien respondió a mano desde el teléfono, el bot deja de contestar esa conversación.
        prisma.whatsappConversation.update({
          where: { id: conversation.id },
          data: { status: ConversationStatus.HUMAN_ACTIVE, lastMessageAt: new Date(), unreadCount: 0 },
        }),
      ]);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return { handled: true, clinicId: clinic.id, kind: "echo" };
      }
      throw error;
    }
    return { handled: true, clinicId: clinic.id, kind: "echo" };
  }

  const deliveryStatus = { "message.delivered": "DELIVERED", "message.read": "READ", "message.failed": "FAILED" } as const;
  if (event.type in deliveryStatus) {
    const status = deliveryStatus[event.type as keyof typeof deliveryStatus];
    await reportOutboundDelivery(prisma, clinic.id, messageId, status);
    return { handled: true, clinicId: clinic.id, kind: "delivery" };
  }

  return { handled: false, reason: "ignored_event" };
}
