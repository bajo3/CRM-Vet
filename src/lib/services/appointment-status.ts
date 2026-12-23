import { DateTime } from "luxon";
import type { AppointmentStatus } from "@prisma/client";

/** Estados a los que puede pasar un turno. Atendido, cancelado y ausente son definitivos. */
const TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDING: ["CONFIRMED", "ATTENDED", "NO_SHOW", "CANCELLED"],
  CONFIRMED: ["ATTENDED", "NO_SHOW", "CANCELLED"],
  ATTENDED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

/** `true` si el turno sigue en pie (se puede reprogramar o cancelar). */
export function isOpenAppointment(status: AppointmentStatus): boolean {
  return TRANSITIONS[status].length > 0;
}

/**
 * Devuelve el motivo por el que el cambio no corresponde, o `null` si es válido. "Atendido" y
 * "Ausente" se habilitan desde el día del turno (no desde la hora: se puede atender antes).
 */
export function appointmentTransitionProblem(
  appointment: { status: AppointmentStatus; startAt: Date },
  next: AppointmentStatus,
  timezone: string,
  now: Date = new Date()
): string | null {
  if (!TRANSITIONS[appointment.status].includes(next)) return "El turno ya está cerrado y no se puede cambiar a ese estado.";
  if (next === "ATTENDED" || next === "NO_SHOW") {
    const endOfToday = DateTime.fromJSDate(now).setZone(timezone).endOf("day").toJSDate();
    if (appointment.startAt > endOfToday) return "Todavía no llegó el día del turno.";
  }
  return null;
}
