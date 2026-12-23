import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { runMessageSweep } from "@/lib/services/message-sweep";
import { OutboxWhatsAppProvider } from "@/lib/services/whatsapp-provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isAuthorized(header: string | null, secret: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header ?? ""), digest(`Bearer ${secret}`));
}

// Envía recordatorios, mensajes programados y reintentos. Lo llama cada 5 minutos un job de pg_cron en
// Supabase (`npm run cron:mensajes`): el plan Hobby de Vercel solo permite tareas diarias.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "No configurado" }, { status: 503 });
  if (!isAuthorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const result = await runMessageSweep(new OutboxWhatsAppProvider());
    // Latido propio: permite saber si el envío automático está corriendo.
    const beatAt = new Date();
    await getPrisma().heartbeat.upsert({ where: { id: "mensajes" }, create: { id: "mensajes", beatAt }, update: { beatAt } });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Falló el envío automático de mensajes", { code: error instanceof Error ? error.message : "UNKNOWN" });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
