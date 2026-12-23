import { getPrisma } from "../prisma";
import { processDueReminders, type ProcessDueRemindersResult } from "./reminders";
import { processDueScheduledMessages, type ProcessDueScheduledMessagesResult } from "./scheduled-messages";
import type { WhatsAppProvider } from "./whatsapp-provider";
import { dispatchAllZernioOutboxes, type ZernioDispatchResult } from "./zernio-outbox";

export type MessageSweepResult = {
  reminders: ProcessDueRemindersResult;
  scheduled: ProcessDueScheduledMessagesResult;
  outbox: ZernioDispatchResult;
};

/**
 * Una vuelta completa de envíos: encola recordatorios y mensajes programados vencidos, y despacha por
 * Zernio lo que haya en la outbox. La usan `/api/cron/mensajes` (producción) y `worker/reminders.ts`.
 */
export async function runMessageSweep(provider: WhatsAppProvider): Promise<MessageSweepResult> {
  const reminders = await processDueReminders(provider);
  const scheduled = await processDueScheduledMessages(provider);
  const outbox = await dispatchAllZernioOutboxes(getPrisma());
  return { reminders, scheduled, outbox };
}
