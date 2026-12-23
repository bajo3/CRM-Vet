// Cliente mínimo para la API v2 de Zernio (https://docs.zernio.com/v2): conexión de WhatsApp
// (profile + Embedded Signup de Meta), envío de mensajes, estado del número y verificación de la
// firma de los webhooks. Server-only: nunca importar desde un client component.

import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const ZERNIO_API_BASE = "https://api.zernio.com/v2";

function apiKey(): string {
  const key = process.env.ZERNIO_API_KEY;
  if (!key) throw new Error("ZERNIO_NOT_CONFIGURED");
  return key;
}

async function zernioFetch(path: string, init: RequestInit = {}) {
  const response = await fetch(`${ZERNIO_API_BASE}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${apiKey()}`,
      "content-type": "application/json",
      ...init.headers,
    },
    signal: AbortSignal.timeout(15_000),
  });
  return response;
}

type ZernioErrorBody = {
  error?: {
    code?: string;
    retryable?: boolean;
    details?: { existingProfileId?: string; platformError?: { code?: string | number } };
  };
};

async function findProfileIdByName(name: string): Promise<string | null> {
  const response = await zernioFetch(`/profiles?${new URLSearchParams({ name }).toString()}`);
  if (!response.ok) return null;
  const body = (await response.json().catch(() => null)) as { data?: { id?: string; name?: string }[] } | null;
  return body?.data?.find((profile) => profile.name === name)?.id ?? null;
}

/**
 * Crea (o recupera, si ya existe una con el mismo nombre) el profile de Zernio para una clínica.
 * Un profile = un cliente/tenant en Zernio; cada clínica del CRM tiene el suyo.
 */
export async function ensureZernioProfile(clinicName: string, clinicId: string): Promise<string> {
  // Los nombres son únicos en Zernio: sin el sufijo, dos clínicas "Patitas" compartirían profile.
  const profileName = `${clinicName} (${clinicId.slice(-8)})`;
  const response = await zernioFetch("/profiles", {
    method: "POST",
    // Clave nueva por pedido: el nombre único ya evita duplicados (409), y una clave fija por clínica
    // daría 422 si la clínica cambió de nombre entre un intento y otro.
    headers: { "idempotency-key": randomUUID() },
    body: JSON.stringify({ name: profileName, description: `CRM Vet — clínica ${clinicId}` }),
  });

  if (response.ok) {
    const created = (await response.json().catch(() => null)) as { id?: string } | null;
    if (created?.id) return created.id;
    throw new Error("ZERNIO_PROFILE_MISSING_ID");
  }

  if (response.status === 409) {
    const body = (await response.json().catch(() => null)) as ZernioErrorBody | null;
    const existingId = body?.error?.details?.existingProfileId ?? (await findProfileIdByName(profileName));
    if (existingId) return existingId;
  }

  throw new Error(`ZERNIO_PROFILE_CREATE_${response.status}`);
}

/**
 * Pide a Zernio la URL de Embedded Signup de Meta para vincular WhatsApp al profile de la clínica (modo
 * coexistencia, que es el default de `onboarding`). Al terminar, la persona vuelve a `redirectUrl` con
 * `connected=whatsapp&accountId=...&connectionId=...`, o con `error=...` y sin accountId si canceló o falló.
 */
export async function getWhatsappConnectUrl(profileId: string, redirectUrl: string): Promise<string> {
  const response = await zernioFetch("/connections", {
    method: "POST",
    // `hostedSelection`: si la cuenta de Meta tiene varios números, Zernio muestra el selector. Sin esto,
    // v2 devuelve a la persona sin cuenta conectada para que el selector lo haga la app.
    body: JSON.stringify({ platform: "whatsapp", profileId, redirectUrl, hostedSelection: true }),
  });
  if (!response.ok) throw new Error(`ZERNIO_CONNECT_${response.status}`);
  const connection = (await response.json()) as { authUrl?: string; status?: string; accountIds?: string[] };
  if (connection.authUrl) return connection.authUrl;
  // Zernio puede reactivar una cuenta que el profile ya tenía, sin pasar por Meta.
  const accountId = connection.status === "connected" ? connection.accountIds?.[0] : undefined;
  if (!accountId) throw new Error("ZERNIO_CONNECT_MISSING_AUTH_URL");
  const callbackUrl = new URL(redirectUrl);
  callbackUrl.searchParams.set("accountId", accountId);
  return callbackUrl.toString();
}

/**
 * Confirma con Zernio que esa cuenta de WhatsApp pertenece al profile de la clínica. El `accountId` del
 * callback llega por la URL, así que no alcanza para vincularla.
 */
export async function isWhatsappAccountInProfile(accountId: string, profileId: string): Promise<boolean> {
  const response = await zernioFetch(`/accounts?${new URLSearchParams({ profileId, platform: "whatsapp" }).toString()}`);
  if (!response.ok) throw new Error(`ZERNIO_ACCOUNTS_${response.status}`);
  const body = (await response.json()) as { data?: { id?: string; platform?: string; profileId?: string }[] };
  return Boolean(
    body.data?.some((account) => account.id === accountId && account.platform === "whatsapp" && account.profileId === profileId)
  );
}

export function isZernioConfigured(): boolean {
  return Boolean(process.env.ZERNIO_API_KEY);
}

/** Ventana de atención de WhatsApp: se puede escribir texto libre hasta 24 h después del último mensaje del cliente. */
export const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

export type ZernioSendResult =
  | { ok: true; messageId: string; conversationId: string | null }
  | { ok: false; retryable: boolean; code: string };

/** v2 dice en `error.retryable` si tiene sentido reintentar; el código sirve para el log. */
function classifyFailure(status: number, payload: unknown): { retryable: boolean; code: string } {
  const error = (payload as ZernioErrorBody | null)?.error;
  const platformCode = error?.details?.platformError?.code;
  const code = [error?.code ?? `HTTP_${status}`, platformCode].filter(Boolean).join(":");
  // El intento anterior con la misma clave sigue en curso: el próximo recibe su resultado.
  if (error?.code === "idempotency_conflict") return { retryable: true, code };
  // Sin cuerpo de error de Zernio (proxy caído, HTML): solo el límite de ritmo y los 5xx son transitorios.
  return { retryable: error?.retryable ?? (status === 429 || status >= 500), code };
}

/**
 * Envía un texto por WhatsApp a través de Zernio.
 * - Con la ventana de 24 h abierta y una conversación conocida, responde dentro de esa conversación.
 * - Si no, abre (o reutiliza) la conversación con un mensaje de utilidad por Direct Send de Meta, que
 *   no necesita plantilla aprobada. Es lo que usan los recordatorios de turnos y controles.
 *
 * `sendKey` identifica el envío: si un intento se cortó pero el mensaje había salido, el reintento con la
 * misma clave recibe el resultado original en vez de mandarlo dos veces.
 */
export async function sendZernioWhatsappText(input: {
  accountId: string;
  phone: string;
  text: string;
  conversationId: string | null;
  windowOpen: boolean;
  sendKey: string;
}): Promise<ZernioSendResult> {
  const body = JSON.stringify(
    input.windowOpen && input.conversationId
      ? { accountId: input.accountId, conversationId: input.conversationId, message: input.text }
      : { accountId: input.accountId, to: `+${input.phone.replace(/\D/g, "")}`, message: input.text, category: "utility" }
  );
  // Zernio rechaza (422) una clave repetida con otro cuerpo, y entre reintentos el cuerpo puede cambiar
  // (se cerró la ventana de 24 h): por eso el cuerpo forma parte de la clave.
  const bodyHash = createHash("sha256").update(body).digest("hex").slice(0, 16);

  let response: Response;
  try {
    response = await zernioFetch("/messages", {
      method: "POST",
      headers: { "idempotency-key": `${input.sendKey}-${bodyHash}` },
      body,
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "NETWORK_ERROR";
    return { ok: false, retryable: code !== "ZERNIO_NOT_CONFIGURED", code };
  }

  const payload = (await response.json().catch(() => null)) as { messageId?: string; conversationId?: string } | null;
  if (!response.ok) return { ok: false, ...classifyFailure(response.status, payload) };
  // Es el id de Meta (`wamid`), el mismo que traen los acuses en `data.object.id`.
  if (!payload?.messageId) return { ok: false, retryable: false, code: "MISSING_MESSAGE_ID" };
  return { ok: true, messageId: payload.messageId, conversationId: payload.conversationId ?? input.conversationId };
}

/**
 * Lee un mensaje reciente de una conversación. Hace falta cuando el webhook llega recortado
 * (`dataTruncated`, eventos de más de 10.000 caracteres), que solo trae los ids.
 */
export async function getZernioMessage(accountId: string, conversationId: string, messageId: string): Promise<unknown> {
  const params = new URLSearchParams({ accountId, sort: "sent-desc", limit: "100" });
  const response = await zernioFetch(`/conversations/${encodeURIComponent(conversationId)}/messages?${params.toString()}`);
  if (!response.ok) throw new Error(`ZERNIO_MESSAGES_${response.status}`);
  const body = (await response.json()) as { data?: { id?: string }[] };
  const message = body.data?.find((item) => item.id === messageId);
  if (!message) throw new Error("ZERNIO_MESSAGE_NOT_FOUND");
  return message;
}

export type ZernioNumberInfo = { phoneNumber: string | null; verifiedName: string | null; status: string | null };

/** Estado en vivo del número conectado (lo lee Zernio directo de Meta). `null` si no se pudo leer. */
export async function getZernioNumberInfo(accountId: string): Promise<ZernioNumberInfo | null> {
  try {
    const response = await zernioFetch(`/channels/whatsapp/${encodeURIComponent(accountId)}`);
    if (!response.ok) return null;
    const body = (await response.json().catch(() => null)) as {
      phone?: { displayPhoneNumber?: string | null; verifiedName?: string | null; status?: string | null } | null;
    } | null;
    return {
      phoneNumber: body?.phone?.displayPhoneNumber ?? null,
      verifiedName: body?.phone?.verifiedName ?? null,
      status: body?.phone?.status ?? null,
    };
  } catch {
    return null;
  }
}

/** Un pedido firmado hace más que esto se rechaza, para que nadie pueda reenviar uno viejo capturado. */
const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

/**
 * Verifica la firma de los webhooks v2 (Standard Webhooks): `webhook-signature` trae `v1,` + HMAC-SHA256 en
 * base64 de `{webhook-id}.{webhook-timestamp}.{cuerpo crudo}`. Un secreto `whsec_` + base64 válido firma con
 * los bytes decodificados; cualquier otro, con su texto en UTF-8.
 */
export function verifyZernioSignature(rawBody: string, headers: Headers, secret: string): boolean {
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signatures = headers.get("webhook-signature");
  if (!id || !timestamp || !signatures) return false;
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!(age <= SIGNATURE_TOLERANCE_SECONDS)) return false;

  const encoded = /^whsec_((?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?)$/.exec(secret)?.[1];
  const key = encoded ? Buffer.from(encoded, "base64") : Buffer.from(secret, "utf8");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest();
  return signatures.split(" ").some((part) => {
    if (!part.startsWith("v1,")) return false;
    const received = Buffer.from(part.slice(3), "base64");
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
}
