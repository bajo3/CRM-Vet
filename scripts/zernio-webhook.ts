// Registra (o actualiza) el webhook v2 de Zernio que alimenta la bandeja de WhatsApp oficial, lo prueba y
// borra el v1 que hubiera con el mismo nombre (esta versión del CRM ya no acepta su firma).
// Correr DESPUÉS de desplegar. Uso: npm run zernio:webhook -- https://crm-vet-three.vercel.app
// Requiere ZERNIO_API_KEY y ZERNIO_WEBHOOK_SECRET (el mismo secreto que tiene configurado Vercel).
import { randomUUID } from "node:crypto";
import "dotenv/config";

const API = "https://api.zernio.com/v2";
const NAME = "crm-vet-whatsapp";
const EVENTS = ["message.received", "message.sent", "message.delivered", "message.read", "message.failed"];

type Webhook = { id: string; name: string; payloadVersion: number };

async function main() {
  const apiKey = process.env.ZERNIO_API_KEY;
  const secret = process.env.ZERNIO_WEBHOOK_SECRET;
  const baseUrl = process.argv[2] ?? process.env.APP_URL;
  if (!apiKey || !secret || !baseUrl) {
    throw new Error("Faltan ZERNIO_API_KEY, ZERNIO_WEBHOOK_SECRET o la URL pública del CRM (argumento o APP_URL).");
  }
  const url = new URL("/api/whatsapp/zernio/webhook", baseUrl).toString();

  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        ...(method === "POST" ? { "idempotency-key": randomUUID() } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      throw new Error(`Zernio rechazó ${method} ${path} (HTTP ${response.status}): ${payload?.error?.code ?? ""} ${payload?.error?.message ?? ""}`);
    }
    return (await response.json()) as T;
  }

  // Un equipo tiene como máximo 50 webhooks: entran todos en una página.
  const { data: webhooks } = await call<{ data: Webhook[] }>("GET", "/webhooks?limit=100");
  const own = webhooks.filter((webhook) => webhook.name === NAME);
  const existing = own.find((webhook) => webhook.payloadVersion === 2);
  const body = { name: NAME, url, events: EVENTS, secret, isActive: true };
  const { id } = existing
    ? await call<Webhook>("PATCH", `/webhooks/${existing.id}`, body)
    : await call<Webhook>("POST", "/webhooks", body);
  console.log(`${existing ? "Actualizado" : "Creado"} el webhook ${NAME} -> ${url}`);

  const test = await call<{ delivered: boolean; errorMessage: string | null }>("POST", `/webhooks/${id}/tests`, { event: "message.received" });
  if (!test.delivered) {
    throw new Error(`El CRM no aceptó el evento de prueba (${test.errorMessage}). Revisá que la última versión esté desplegada y que ZERNIO_WEBHOOK_SECRET sea el mismo en Vercel. No se borró ningún webhook.`);
  }
  console.log("El CRM aceptó el evento de prueba.");

  for (const legacy of own.filter((webhook) => webhook.payloadVersion !== 2)) {
    await call("DELETE", `/webhooks/${legacy.id}`);
    console.log("Borrado el webhook v1 anterior.");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
