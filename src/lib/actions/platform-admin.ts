"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getPrisma } from "../prisma";
import { getSession } from "../auth/session";
import { hashPassword } from "../auth/password";
import {
  approveClinicSchema,
  rejectClinicSchema,
  resetOwnerPasswordSchema,
  type ApproveClinicInput,
  type RejectClinicInput,
  type ResetOwnerPasswordInput,
} from "../validation/platform-admin";
import type { ActionFailure, ActionResult } from "./types";

const NOT_AUTHORIZED: ActionFailure = { ok: false, message: "No tenés permisos para administrar clínicas." };

async function requireSuperAdminSession() {
  const session = await getSession();
  return session?.superAdmin ? session : null;
}

export type ApproveClinicResult = ActionResult;

/** Aprueba una clínica (o revierte un rechazo anterior). Solo superadmin. */
export async function approveClinic(input: ApproveClinicInput): Promise<ApproveClinicResult> {
  if (!(await requireSuperAdminSession())) return NOT_AUTHORIZED;

  const parsed = approveClinicSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Revisá los datos ingresados." };

  await getPrisma().clinic.update({
    where: { id: parsed.data.clinicId },
    data: { status: "APPROVED", statusReason: null },
  });
  revalidatePath("/admin/clinicas");
  return { ok: true };
}

export type RejectClinicResult = ActionResult;

/** Rechaza una clínica (no la borra: solo marca el estado, para poder revertir con approveClinic). Solo superadmin. */
export async function rejectClinic(input: RejectClinicInput): Promise<RejectClinicResult> {
  if (!(await requireSuperAdminSession())) return NOT_AUTHORIZED;

  const parsed = rejectClinicSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Revisá los datos ingresados." };

  await getPrisma().clinic.update({
    where: { id: parsed.data.clinicId },
    data: { status: "REJECTED", statusReason: parsed.data.reason || null },
  });
  revalidatePath("/admin/clinicas");
  return { ok: true };
}

// Sin letras ni números que se confundan al dictarlos (0/O, 1/l/I).
const TEMP_PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateTempPassword(length = 10): string {
  let password = "";
  for (let index = 0; index < length; index += 1) password += TEMP_PASSWORD_ALPHABET[randomInt(TEMP_PASSWORD_ALPHABET.length)];
  return password;
}

export type ResetOwnerPasswordResult = ActionResult<{ tempPassword: string; ownerEmail: string }>;

/**
 * Le pone una contraseña temporal al dueño/a de una clínica que se olvidó la suya (la única persona
 * que no puede pedírsela a nadie dentro de su clínica). Solo superadmin. La contraseña se devuelve
 * una sola vez para dictársela; no se guarda en texto plano en ningún lado.
 */
export async function resetOwnerPassword(input: ResetOwnerPasswordInput): Promise<ResetOwnerPasswordResult> {
  if (!(await requireSuperAdminSession())) return NOT_AUTHORIZED;

  const parsed = resetOwnerPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Revisá los datos ingresados." };

  const prisma = getPrisma();
  const clinic = await prisma.clinic.findUnique({ where: { id: parsed.data.clinicId }, select: { isDemo: true } });
  if (!clinic) return { ok: false, message: "No encontramos esa clínica." };
  if (clinic.isDemo) return { ok: false, message: "La clínica de demostración no permite cambiar contraseñas." };

  const owner = await prisma.clinicMember.findFirst({
    where: { clinicId: parsed.data.clinicId, role: "OWNER", active: true },
    orderBy: { id: "asc" },
    select: { user: { select: { id: true, email: true, isSuperAdmin: true } } },
  });
  if (!owner) return { ok: false, message: "Esa clínica no tiene un dueño/a activo." };
  if (owner.user.isSuperAdmin) return { ok: false, message: "Para tu propia cuenta usá \"Cambiar mi contraseña\"." };

  const tempPassword = generateTempPassword();
  await prisma.user.update({ where: { id: owner.user.id }, data: { passwordHash: await hashPassword(tempPassword) } });
  return { ok: true, tempPassword, ownerEmail: owner.user.email };
}
