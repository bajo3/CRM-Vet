import { beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { verifyPassword } from "../src/lib/auth/password";
import { registerClinicSchema } from "../src/lib/validation/clinic-registration";
import { createTestClinic, prisma, resetDatabase } from "./setup/db";

async function createOwner(clinicId: string) {
  const user = await prisma.user.create({ data: { name: "Dueña Test", email: `${randomUUID()}@test.local`, passwordHash: "x" } });
  await prisma.clinicMember.create({ data: { clinicId, userId: user.id, role: "OWNER", active: true } });
  return user;
}

function mockSession(session: Record<string, unknown> | null) {
  vi.doMock("next/cache", () => ({ revalidatePath: vi.fn() }));
  vi.doMock("../src/lib/auth/session", async () => {
    const actual = await vi.importActual<typeof import("../src/lib/auth/session")>("../src/lib/auth/session");
    return { ...actual, getSession: vi.fn().mockResolvedValue(session) };
  });
}

describe("restablecer la contraseña del dueño/a (superadmin)", () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    await resetDatabase();
  });

  it("genera una contraseña temporal que sirve para entrar", async () => {
    const clinic = await createTestClinic();
    const owner = await createOwner(clinic.id);
    mockSession({ userId: "admin", clinicId: "", role: "OWNER", name: "Admin", superAdmin: true });
    const { resetOwnerPassword } = await import("../src/lib/actions/platform-admin");

    const result = await resetOwnerPassword({ clinicId: clinic.id });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ownerEmail).toBe(owner.email);
    expect(result.tempPassword).toHaveLength(10);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(await verifyPassword(result.tempPassword, stored.passwordHash!)).toBe(true);
  });

  it("rechaza a quien no es superadmin", async () => {
    const clinic = await createTestClinic();
    const owner = await createOwner(clinic.id);
    mockSession({ userId: owner.id, clinicId: clinic.id, role: "OWNER", name: "Dueña" });
    const { resetOwnerPassword } = await import("../src/lib/actions/platform-admin");

    const result = await resetOwnerPassword({ clinicId: clinic.id });
    expect(result.ok).toBe(false);
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(stored.passwordHash).toBe("x");
  });

  it("no toca la clínica de demostración", async () => {
    const clinic = await createTestClinic();
    await prisma.clinic.update({ where: { id: clinic.id }, data: { isDemo: true } });
    await createOwner(clinic.id);
    mockSession({ userId: "admin", clinicId: "", role: "OWNER", name: "Admin", superAdmin: true });
    const { resetOwnerPassword } = await import("../src/lib/actions/platform-admin");

    expect((await resetOwnerPassword({ clinicId: clinic.id })).ok).toBe(false);
  });
});

describe("registro: aceptación de términos", () => {
  const base = { clinicName: "Vet", clinicPhone: "", name: "Julia", email: "julia@test.local", password: "12345678", confirmPassword: "12345678" };

  it("exige aceptar los términos", () => {
    expect(registerClinicSchema.safeParse({ ...base, acceptTerms: false }).success).toBe(false);
    expect(registerClinicSchema.safeParse({ ...base, acceptTerms: true }).success).toBe(true);
  });
});
