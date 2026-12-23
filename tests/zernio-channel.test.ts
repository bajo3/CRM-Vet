import { createHmac, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as zernioWebhookPOST } from "../src/app/api/whatsapp/zernio/webhook/route";
import { dispatchZernioOutbox } from "../src/lib/services/zernio-outbox";
import { verifyZernioSignature } from "../src/lib/whatsapp/zernio-client";
import { handleZernioWebhook, type ZernioWebhookEvent } from "../src/lib/whatsapp/zernio-webhook";
import { createTestClinic, prisma, resetDatabase } from "./setup/db";

const SECRET = "zernio-test-secret";
const PHONE = "5491100000077";

async function createZernioClinic() {
  const clinic = await createTestClinic({ name: "Clínica Zernio" });
  return prisma.clinic.update({
    where: { id: clinic.id },
    data: { status: "APPROVED", zernioAccountId: `acc-${randomUUID()}` },
  });
}

type ZernioMessage = ZernioWebhookEvent["data"]["object"];

function receivedEvent(accountId: string, overrides: Partial<ZernioMessage> = {}): ZernioWebhookEvent {
  const object: ZernioMessage = {
    id: `wamid.${randomUUID()}`,
    conversationId: "zconv-1",
    accountId,
    platform: "whatsapp",
    direction: "incoming",
    message: "hola",
    attachments: [],
    senderId: PHONE,
    senderName: "Laura",
    senderPhoneNumber: `+${PHONE}`,
    sentVia: null,
    sentAt: new Date().toISOString(),
    ...overrides,
  };
  return { id: `evt-${randomUUID()}`, type: "message.received", data: { object, conversation: { participantId: PHONE } } };
}

/** Encabezados de un webhook v2 firmado (Standard Webhooks). */
function signedHeaders(body: string, key: string | Buffer, timestamp = Math.floor(Date.now() / 1000)) {
  const signature = createHmac("sha256", key).update(`evt-1.${timestamp}.${body}`).digest("base64");
  return new Headers({ "webhook-id": "evt-1", "webhook-timestamp": String(timestamp), "webhook-signature": `v1,${signature}` });
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("canal de WhatsApp vía Zernio", () => {
  beforeEach(async () => {
    process.env.ZERNIO_API_KEY = "sk_test";
    process.env.ZERNIO_WEBHOOK_SECRET = SECRET;
    await resetDatabase();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("verifica la firma Standard Webhooks del cuerpo crudo", () => {
    const body = JSON.stringify({ hello: "world" });
    const headers = signedHeaders(body, SECRET);
    expect(verifyZernioSignature(body, headers, SECRET)).toBe(true);
    expect(verifyZernioSignature(`${body} `, headers, SECRET)).toBe(false);
    expect(verifyZernioSignature(body, headers, "otro-secreto")).toBe(false);
    expect(verifyZernioSignature(body, new Headers(), SECRET)).toBe(false);

    const key = Buffer.from("clave-de-prueba-de-32-bytes-1234");
    expect(verifyZernioSignature(body, signedHeaders(body, key), `whsec_${key.toString("base64")}`)).toBe(true);
  });

  it("rechaza una firma válida pero vieja", () => {
    const old = Math.floor(Date.now() / 1000) - 10 * 60;
    expect(verifyZernioSignature("{}", signedHeaders("{}", SECRET, old), SECRET)).toBe(false);
  });

  it("el webhook rechaza pedidos sin firma válida, incluida la de v1", async () => {
    const body = JSON.stringify(receivedEvent("acc-1"));
    const request = new NextRequest("http://localhost/api/whatsapp/zernio/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "x-zernio-signature": createHmac("sha256", SECRET).update(body).digest("hex") },
      body,
    });
    expect((await zernioWebhookPOST(request)).status).toBe(401);
  });

  it("el webhook acepta el evento de prueba de Zernio sin crear nada", async () => {
    const clinic = await createZernioClinic();
    const body = JSON.stringify({ ...receivedEvent(clinic.zernioAccountId!), test: true });
    const request = new NextRequest("http://localhost/api/whatsapp/zernio/webhook", { method: "POST", headers: signedHeaders(body, SECRET), body });
    const response = await zernioWebhookPOST(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, handled: false });
    expect(await prisma.whatsappMessage.count()).toBe(0);
  });

  it("un mensaje entrante crea la conversación, recuerda el id de Zernio y encola la respuesta del bot", async () => {
    const clinic = await createZernioClinic();
    const outcome = await handleZernioWebhook(receivedEvent(clinic.zernioAccountId!));
    expect(outcome).toMatchObject({ handled: true, kind: "incoming", queuedReply: true });

    const conversation = await prisma.whatsappConversation.findFirstOrThrow({ where: { clinicId: clinic.id, phone: PHONE } });
    expect(conversation.zernioConversationId).toBe("zconv-1");
    expect(conversation.lastInboundAt).not.toBeNull();
    const queued = await prisma.whatsappMessage.findMany({ where: { conversationId: conversation.id, direction: "OUTBOUND" } });
    expect(queued).toHaveLength(1);
    expect(queued[0].status).toBe("HUMAN_QUEUED");
  });

  it("un reintento del mismo mensaje entrante no se procesa dos veces", async () => {
    const clinic = await createZernioClinic();
    const event = receivedEvent(clinic.zernioAccountId!, { id: "wamid.DUP" });
    await handleZernioWebhook(event);
    const second = await handleZernioWebhook({ ...event, id: "evt-otro" });
    expect(second).toMatchObject({ handled: true, queuedReply: false });
    expect(await prisma.whatsappMessage.count({ where: { clinicId: clinic.id, direction: "INBOUND" } })).toBe(1);
  });

  it("lee el mensaje completo cuando el evento llega recortado", async () => {
    const clinic = await createZernioClinic();
    const event = receivedEvent(clinic.zernioAccountId!, { id: "wamid.LARGO", message: "texto completo" });
    const fetchMock = vi.fn(async () => jsonResponse(200, { data: [event.data.object], pagination: { nextCursor: null, hasMore: false } }));
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await handleZernioWebhook({
      ...event,
      dataTruncated: true,
      data: { ...event.data, object: { id: "wamid.LARGO", conversationId: "zconv-1", accountId: clinic.zernioAccountId! } },
    });
    expect(outcome).toMatchObject({ handled: true, kind: "incoming" });
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toContain("https://api.zernio.com/v2/conversations/zconv-1/messages?");
    expect(await prisma.whatsappMessage.findFirst({ where: { clinicId: clinic.id, direction: "INBOUND", content: "texto completo" } })).not.toBeNull();
  });

  it("no crea un cliente con un id de WhatsApp que no es un teléfono", async () => {
    const clinic = await createZernioClinic();
    const event = receivedEvent(clinic.zernioAccountId!, { senderId: "AR.13491208655302741918", senderPhoneNumber: null });
    const outcome = await handleZernioWebhook({ ...event, data: { ...event.data, conversation: { participantId: "AR.13491208655302741918" } } });
    expect(outcome).toMatchObject({ handled: false, reason: "no_phone" });
    expect(await prisma.whatsappConversation.count()).toBe(0);
  });

  it("ignora eventos de cuentas que no pertenecen a ninguna clínica", async () => {
    await createZernioClinic();
    const outcome = await handleZernioWebhook(receivedEvent("acc-desconocida"));
    expect(outcome).toMatchObject({ handled: false, reason: "unknown_account" });
    expect(await prisma.whatsappMessage.count()).toBe(0);
  });

  it("dentro de la ventana de 24 h responde en la conversación existente de Zernio", async () => {
    const clinic = await createZernioClinic();
    await handleZernioWebhook(receivedEvent(clinic.zernioAccountId!));

    const fetchMock = vi.fn(async () => jsonResponse(200, { messageId: "wamid.OUT", conversationId: "zconv-1" }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await dispatchZernioOutbox(prisma, clinic.id);
    expect(result).toEqual({ sent: 1, failed: 0 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.zernio.com/v2/messages");
    expect(JSON.parse(init.body as string)).toEqual({ accountId: clinic.zernioAccountId, conversationId: "zconv-1", message: expect.any(String) });

    const sent = await prisma.whatsappMessage.findFirstOrThrow({ where: { clinicId: clinic.id, direction: "OUTBOUND" } });
    expect(sent).toMatchObject({ status: "SENT", externalMessageId: "wamid.OUT" });
  });

  it("fuera de la ventana (ej. un recordatorio) abre la conversación con un mensaje de utilidad", async () => {
    const clinic = await createZernioClinic();
    const conversation = await prisma.whatsappConversation.create({ data: { clinicId: clinic.id, phone: PHONE } });
    await prisma.whatsappMessage.create({
      data: { clinicId: clinic.id, conversationId: conversation.id, direction: "OUTBOUND", content: "Recordatorio", status: "HUMAN_QUEUED" },
    });

    const fetchMock = vi.fn(async () => jsonResponse(200, { messageId: "wamid.X", conversationId: "zconv-new" }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await dispatchZernioOutbox(prisma, clinic.id)).toEqual({ sent: 1, failed: 0 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.zernio.com/v2/messages");
    expect(JSON.parse(init.body as string)).toEqual({ accountId: clinic.zernioAccountId, to: `+${PHONE}`, category: "utility", message: "Recordatorio" });
    expect((await prisma.whatsappConversation.findUniqueOrThrow({ where: { id: conversation.id } })).zernioConversationId).toBe("zconv-new");
  });

  it("un rechazo permanente de Meta deja el mensaje como no enviado sin reintentar", async () => {
    const clinic = await createZernioClinic();
    const conversation = await prisma.whatsappConversation.create({ data: { clinicId: clinic.id, phone: PHONE } });
    const message = await prisma.whatsappMessage.create({
      data: { clinicId: clinic.id, conversationId: conversation.id, direction: "OUTBOUND", content: "Hola", status: "HUMAN_QUEUED" },
    });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(400, { error: { code: "platform_api_error", message: "not eligible", retryable: false } })));

    expect(await dispatchZernioOutbox(prisma, clinic.id)).toEqual({ sent: 0, failed: 1 });
    expect((await prisma.whatsappMessage.findUniqueOrThrow({ where: { id: message.id } })).status).toBe("FAILED");
  });

  it("no envía mensajes que esperaron demasiado en la cola (ej. antes de conectar WhatsApp)", async () => {
    const clinic = await createZernioClinic();
    const conversation = await prisma.whatsappConversation.create({ data: { clinicId: clinic.id, phone: PHONE } });
    const message = await prisma.whatsappMessage.create({
      data: {
        clinicId: clinic.id,
        conversationId: conversation.id,
        direction: "OUTBOUND",
        content: "Tu turno es mañana",
        status: "HUMAN_QUEUED",
        createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
      },
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    expect(await dispatchZernioOutbox(prisma, clinic.id)).toEqual({ sent: 0, failed: 1 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await prisma.whatsappMessage.findUniqueOrThrow({ where: { id: message.id } })).status).toBe("FAILED");
  });

  it("un error transitorio vuelve el mensaje a la cola para reintentarlo", async () => {
    const clinic = await createZernioClinic();
    const conversation = await prisma.whatsappConversation.create({ data: { clinicId: clinic.id, phone: PHONE } });
    const message = await prisma.whatsappMessage.create({
      data: { clinicId: clinic.id, conversationId: conversation.id, direction: "OUTBOUND", content: "Hola", status: "HUMAN_QUEUED" },
    });
    const fetchMock = vi.fn(async () => jsonResponse(503, { error: { code: "platform_api_error", message: "unavailable", retryable: true } }));
    vi.stubGlobal("fetch", fetchMock);

    await dispatchZernioOutbox(prisma, clinic.id);
    expect(await prisma.whatsappMessage.findUniqueOrThrow({ where: { id: message.id } })).toMatchObject({ status: "HUMAN_QUEUED", attempts: 1 });

    // El reintento lleva la misma clave, así Zernio no manda dos veces un mensaje que ya había salido.
    await dispatchZernioOutbox(prisma, clinic.id);
    const keys = fetchMock.mock.calls.map((call) => new Headers((call as unknown as [string, RequestInit])[1].headers).get("idempotency-key"));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it("registra entregado y leído a partir de los webhooks de Zernio", async () => {
    const clinic = await createZernioClinic();
    const conversation = await prisma.whatsappConversation.create({ data: { clinicId: clinic.id, phone: PHONE, zernioConversationId: "zconv-1" } });
    const message = await prisma.whatsappMessage.create({
      data: { clinicId: clinic.id, conversationId: conversation.id, direction: "OUTBOUND", content: "Hola", status: "SENT", externalMessageId: "wamid.ABC" },
    });
    const event = receivedEvent(clinic.zernioAccountId!, { id: "wamid.ABC", direction: "outgoing", sentVia: "api" });
    await handleZernioWebhook({ ...event, type: "message.delivered" });
    expect((await prisma.whatsappMessage.findUniqueOrThrow({ where: { id: message.id } })).status).toBe("DELIVERED");
    await handleZernioWebhook({ ...event, type: "message.read" });
    expect((await prisma.whatsappMessage.findUniqueOrThrow({ where: { id: message.id } })).status).toBe("READ");
  });

  it("una respuesta escrita desde el teléfono queda en la bandeja y frena al bot", async () => {
    const clinic = await createZernioClinic();
    const conversation = await prisma.whatsappConversation.create({ data: { clinicId: clinic.id, phone: PHONE, zernioConversationId: "zconv-1" } });
    const event = receivedEvent(clinic.zernioAccountId!, { direction: "outgoing", message: "Te atiendo yo", sentVia: null });
    const outcome = await handleZernioWebhook({ ...event, type: "message.sent" });
    expect(outcome).toMatchObject({ handled: true, kind: "echo" });
    expect((await prisma.whatsappConversation.findUniqueOrThrow({ where: { id: conversation.id } })).status).toBe("HUMAN_ACTIVE");
    expect(await prisma.whatsappMessage.findFirst({ where: { conversationId: conversation.id, content: "Te atiendo yo", status: "SENT" } })).not.toBeNull();
  });

  it("el aviso de un envío del propio CRM no frena al bot ni duplica el mensaje", async () => {
    const clinic = await createZernioClinic();
    const conversation = await prisma.whatsappConversation.create({ data: { clinicId: clinic.id, phone: PHONE, zernioConversationId: "zconv-1" } });
    const event = receivedEvent(clinic.zernioAccountId!, { direction: "outgoing", message: "Hola, soy el bot", sentVia: "api" });
    expect(await handleZernioWebhook({ ...event, type: "message.sent" })).toMatchObject({ handled: false, reason: "own_send" });
    expect((await prisma.whatsappConversation.findUniqueOrThrow({ where: { id: conversation.id } })).status).toBe(conversation.status);
    expect(await prisma.whatsappMessage.count()).toBe(0);
  });
});
