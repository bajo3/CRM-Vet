import "dotenv/config";
import pino from "pino";
import { runMessageSweep } from "../src/lib/services/message-sweep";
import { MockWhatsAppProvider, OutboxWhatsAppProvider, type WhatsAppProvider } from "../src/lib/services/whatsapp-provider";

const INTERVAL_MS = 60_000;
const logger = pino({ level: process.env.WHATSAPP_LOG_LEVEL || "info" });

// `mock` (default): no envía nada real, solo loguea — útil en desarrollo.
// `outbox` (producción): encola el recordatorio como WhatsappMessage HUMAN_QUEUED y más abajo, en la
// misma vuelta, se envía por Zernio. Ver REMINDER_PROVIDER en .env.example / README.
const providerName = process.env.REMINDER_PROVIDER === "outbox" ? "outbox" : "mock";
const provider: WhatsAppProvider = providerName === "outbox" ? new OutboxWhatsAppProvider() : new MockWhatsAppProvider();
logger.info({ provider: providerName }, "Proveedor de WhatsApp para recordatorios");

async function runOnce() {
  const { reminders, scheduled, outbox } = await runMessageSweep(provider);
  const total = [reminders, scheduled, outbox].flatMap((result) => Object.values(result)).reduce((sum, value) => sum + value, 0);
  if (total > 0) logger.info({ reminders, scheduled, outbox }, "Mensajes procesados");
  else logger.debug("Sin mensajes pendientes");
}

async function main() {
  const once = process.argv.includes("--once");
  if (once) {
    await runOnce();
    return;
  }
  logger.info({ intervalMs: INTERVAL_MS }, "Worker de recordatorios iniciado");
  for (;;) {
    try {
      await runOnce();
    } catch (error) {
      logger.error({ code: error instanceof Error ? error.message : "UNKNOWN" }, "Fallo al procesar recordatorios");
    }
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
  }
}

void main();
