import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createTestClient, createTestClinic, createTestPet, createTestVet, prisma, resetDatabase } from "./setup/db";

const DAY = 24 * 60 * 60 * 1000;

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

async function setupClinic() {
  const clinic = await createTestClinic();
  const vet = await createTestVet(clinic.id);
  const client = await createTestClient(clinic.id);
  const pet = await createTestPet(clinic.id, client.id);
  return { clinic, vet, client, pet };
}

beforeEach(async () => {
  vi.resetModules();
  process.env.ZERNIO_API_KEY = "sk_test";
  await resetDatabase();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock("next/headers");
  vi.doUnmock("../src/lib/auth/session");
  delete process.env.CRON_SECRET;
});

describe("envío automático de mensajes (/api/cron/mensajes)", () => {
  const call = async (authorization?: string) => {
    const { GET } = await import("../src/app/api/cron/mensajes/route");
    return GET(new Request("https://crm.test/api/cron/mensajes", { headers: authorization ? { authorization } : {} }));
  };

  it("rechaza llamadas sin el secreto", async () => {
    expect((await call("Bearer x")).status).toBe(503);
    process.env.CRON_SECRET = "secreto-de-prueba";
    expect((await call()).status).toBe(401);
    expect((await call("Bearer otro")).status).toBe(401);
  });

  it("envía por Zernio el recordatorio vencido y descarta el de un turno que ya pasó", async () => {
    process.env.CRON_SECRET = "secreto-de-prueba";
    const { clinic, vet, client, pet } = await setupClinic();
    await prisma.clinic.update({ where: { id: clinic.id }, data: { status: "APPROVED", zernioAccountId: "acc-1" } });
    for (const [key, startAt] of [["futuro", new Date(Date.now() + DAY / 2)], ["pasado", new Date(Date.now() - DAY)]] as const) {
      const appointment = await prisma.appointment.create({
        data: { clinicId: clinic.id, petId: pet.id, veterinarianId: vet.id, reason: "Control", startAt, endAt: new Date(startAt.getTime() + 1_800_000) },
      });
      await prisma.reminder.create({
        data: { clinicId: clinic.id, clientId: client.id, petId: pet.id, appointmentId: appointment.id, type: "APPOINTMENT_REMINDER", scheduledAt: new Date(startAt.getTime() - DAY), deduplicationKey: key },
      });
    }
    const fetchMock = vi.fn(async () => jsonResponse(200, { messageId: "wamid.1", conversationId: "zconv" }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await call("Bearer secreto-de-prueba");
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const reminders = await prisma.reminder.findMany({ orderBy: { deduplicationKey: "asc" } });
    expect(reminders.map((reminder) => [reminder.deduplicationKey, reminder.status])).toEqual([["futuro", "SENT"], ["pasado", "CANCELLED"]]);
    expect((await prisma.whatsappMessage.findFirstOrThrow()).status).toBe("SENT");
  });
});

describe("callback de conexión de WhatsApp", () => {
  async function connect(data: unknown[]) {
    const clinic = await createTestClinic();
    await prisma.clinic.update({ where: { id: clinic.id }, data: { zernioProfileId: "prof-1" } });
    vi.doMock("../src/lib/auth/session", async () => {
      const actual = await vi.importActual<typeof import("../src/lib/auth/session")>("../src/lib/auth/session");
      return { ...actual, getSession: vi.fn().mockResolvedValue({ userId: "u", clinicId: clinic.id, role: "OWNER", name: "Dueña" }) };
    });
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, { data, pagination: { nextCursor: null, hasMore: false } })));
    const { GET } = await import("../src/app/api/whatsapp/zernio/callback/route");
    const response = await GET(new NextRequest("https://crm.test/api/whatsapp/zernio/callback?connected=whatsapp&accountId=acc-1&connectionId=conn-1"));
    const result = new URL(response.headers.get("location")!).searchParams.get("whatsapp");
    return { result, saved: (await prisma.clinic.findUniqueOrThrow({ where: { id: clinic.id } })).zernioAccountId };
  }

  it("guarda la cuenta cuando Zernio confirma que es del profile", async () => {
    expect(await connect([{ id: "acc-1", platform: "whatsapp", profileId: "prof-1" }])).toEqual({ result: "connected", saved: "acc-1" });
  });

  it("rechaza una cuenta que no pertenece al profile de la clínica", async () => {
    expect(await connect([{ id: "acc-2", platform: "whatsapp", profileId: "prof-1" }])).toEqual({ result: "mismatch", saved: null });
  });

  it("dos clínicas con el mismo nombre piden profiles distintos", async () => {
    const names: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      names.push(JSON.parse(init.body as string).name);
      return jsonResponse(201, { id: `prof-${names.length}` });
    }));
    const { ensureZernioProfile } = await import("../src/lib/whatsapp/zernio-client");
    await ensureZernioProfile("Patitas", "clinica-aaaaaaaa");
    await ensureZernioProfile("Patitas", "clinica-bbbbbbbb");
    expect(new Set(names).size).toBe(2);
  });
});

describe("login", () => {
  it("frena los intentos repetidos sobre la misma cuenta", async () => {
    vi.doMock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }), cookies: vi.fn() }));
    const { login } = await import("../src/lib/actions/auth");
    const attempt = (email: string) => login({ email, password: "incorrecta1" });
    for (let i = 0; i < 10; i++) expect(await attempt("duena@test.local")).toMatchObject({ message: "Correo o contraseña incorrectos." });
    expect(await attempt("duena@test.local")).toMatchObject({ ok: false, message: expect.stringContaining("Demasiados intentos") });
    expect(await attempt("otra@test.local")).toMatchObject({ message: "Correo o contraseña incorrectos." });
  });
});

describe("fechas de la demo", () => {
  it("corre los turnos en semanas enteras y no toca otras clínicas", async () => {
    const demo = await setupClinic();
    const real = await setupClinic();
    await prisma.clinic.update({ where: { id: demo.clinic.id }, data: { isDemo: true } });
    const old = new Date(Date.now() - 76 * DAY);
    const older = new Date(old.getTime() - 7 * DAY);
    for (const { clinic, vet, pet } of [demo, real]) {
      for (const startAt of [older, old]) {
        await prisma.appointment.create({ data: { clinicId: clinic.id, petId: pet.id, veterinarianId: vet.id, reason: "Control", startAt, endAt: new Date(startAt.getTime() + 1_800_000) } });
      }
    }
    const conversation = await prisma.whatsappConversation.create({ data: { clinicId: demo.clinic.id, phone: "5491100000001" } });
    const message = await prisma.whatsappMessage.create({
      data: { clinicId: demo.clinic.id, conversationId: conversation.id, direction: "INBOUND", content: "hola", status: "RECEIVED", createdAt: old },
    });

    const { refreshDemoDates } = await import("../src/lib/services/demo-dates");
    const weeks = await refreshDemoDates();
    expect(weeks).toBe(12);

    const dates = async (clinicId: string) => (await prisma.appointment.findMany({ where: { clinicId }, orderBy: { startAt: "asc" } })).map((row) => row.startAt.getTime());
    expect(await dates(demo.clinic.id)).toEqual([older, old].map((date) => date.getTime() + 84 * DAY));
    expect(await dates(real.clinic.id)).toEqual([older, old].map((date) => date.getTime()));
    expect((await prisma.whatsappMessage.findUniqueOrThrow({ where: { id: message.id } })).createdAt.getTime()).toBe(old.getTime() + 77 * DAY);
    expect(await refreshDemoDates()).toBe(0);
  });
});
