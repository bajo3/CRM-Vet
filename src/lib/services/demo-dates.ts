import { getPrisma } from "../prisma";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

/**
 * Corre hacia adelante las fechas de la clínica demo, en semanas enteras (mantiene el día y la hora),
 * para que su agenda siempre tenga turnos próximos. Solo toca clínicas `isDemo`. Devuelve cuántas
 * semanas movió.
 */
export async function refreshDemoDates(now: Date = new Date()): Promise<number> {
  const prisma = getPrisma();
  const clinic = await prisma.clinic.findFirst({ where: { isDemo: true }, select: { id: true } });
  if (!clinic) return 0;
  const clinicId = clinic.id;

  // Se ignoran turnos muy lejanos que haya cargado un visitante: no deben frenar la actualización.
  const latest = await prisma.appointment.findFirst({
    where: { clinicId, startAt: { lt: new Date(now.getTime() + 14 * MS_PER_DAY) } },
    orderBy: { startAt: "desc" },
    select: { startAt: true },
  });
  if (!latest) return 0;
  const weeks = Math.ceil((now.getTime() + 7 * MS_PER_DAY - latest.startAt.getTime()) / MS_PER_WEEK);
  if (weeks <= 0) return 0;

  const shift = (date: Date) => new Date(date.getTime() + weeks * MS_PER_WEEK);
  // Lo que ya ocurrió (mensajes, historial) no puede quedar en el futuro: esas filas se mueven una semana menos.
  const nowUtc = now.toISOString().replace("Z", "");
  const interval = `${weeks * 7} days`;
  await prisma.$transaction(
    async (tx) => {
      // Del último al primero: así ningún turno pisa el horario de otro que todavía no se movió.
      const appointments = await tx.appointment.findMany({
        where: { clinicId },
        orderBy: { startAt: "desc" },
        select: { id: true, startAt: true, endAt: true },
      });
      for (const { id, startAt, endAt } of appointments) {
        await tx.appointment.update({ where: { id }, data: { startAt: shift(startAt), endAt: shift(endAt) } });
      }
      await tx.$executeRaw`UPDATE "Reminder" SET "scheduledAt" = "scheduledAt" + ${interval}::interval, "sentAt" = "sentAt" + ${interval}::interval WHERE "clinicId" = ${clinicId}`;
      await tx.$executeRaw`UPDATE "MedicalRecord" SET "createdAt" = CASE WHEN "createdAt" + ${interval}::interval > ${nowUtc}::timestamp THEN "createdAt" + ${interval}::interval - interval '7 days' ELSE "createdAt" + ${interval}::interval END, "nextDueDate" = "nextDueDate" + ${interval}::interval WHERE "clinicId" = ${clinicId}`;
      await tx.$executeRaw`UPDATE "WhatsappMessage" SET "createdAt" = CASE WHEN "createdAt" + ${interval}::interval > ${nowUtc}::timestamp THEN "createdAt" + ${interval}::interval - interval '7 days' ELSE "createdAt" + ${interval}::interval END WHERE "clinicId" = ${clinicId}`;
      await tx.$executeRaw`UPDATE "WhatsappConversation" SET "lastMessageAt" = CASE WHEN "lastMessageAt" + ${interval}::interval > ${nowUtc}::timestamp THEN "lastMessageAt" + ${interval}::interval - interval '7 days' ELSE "lastMessageAt" + ${interval}::interval END WHERE "clinicId" = ${clinicId}`;
    },
    { timeout: 30_000 }
  );
  return weeks;
}
