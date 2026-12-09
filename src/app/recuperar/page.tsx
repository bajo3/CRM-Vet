import Link from "next/link";
import type { Metadata } from "next";
import { KeyRound, MessageCircle, PawPrint, Users } from "lucide-react";
import { getSupportWhatsappUrl } from "@/lib/support";

export const metadata: Metadata = { title: "Recuperar contraseña | Vet Simple" };

export default function RecuperarPage() {
  const supportUrl = getSupportWhatsappUrl("Hola, soy dueño/a de una clínica en Vet Simple y me olvidé la contraseña.");

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-brand-600 text-white shadow-sm shadow-brand-200">
            <PawPrint size={28} />
          </span>
          <div>
            <div className="text-lg font-semibold">¿Te olvidaste la contraseña?</div>
            <div className="text-sm text-slate-500">Te ayudamos a volver a entrar</div>
          </div>
        </div>

        <div className="space-y-3">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-2 flex items-center gap-2 font-semibold">
              <Users size={18} className="text-brand-600" />
              Si trabajás en una clínica
            </div>
            <p className="text-sm leading-6 text-slate-600">
              Pedile al dueño o dueña de la clínica que te ponga una contraseña nueva desde{" "}
              <span className="font-medium text-slate-800">Configuración → Equipo</span>. Después la cambiás por una tuya desde{" "}
              <span className="font-medium text-slate-800">Mi cuenta</span>.
            </p>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-2 flex items-center gap-2 font-semibold">
              <KeyRound size={18} className="text-brand-600" />
              Si sos el dueño o dueña
            </div>
            <p className="text-sm leading-6 text-slate-600">
              Escribinos con el correo con el que te registraste. Verificamos que seas vos y te damos una contraseña
              temporal para que entres y la cambies.
            </p>
            {supportUrl ? (
              <a
                href={supportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-sm font-medium text-white shadow-sm shadow-brand-200 hover:bg-brand-700"
              >
                <MessageCircle size={16} />
                Escribir a soporte por WhatsApp
              </a>
            ) : (
              <p className="mt-3 text-sm text-slate-500">Contactá a quien te dio de alta en Vet Simple.</p>
            )}
          </section>
        </div>

        <p className="mt-4 text-center text-sm text-slate-500">
          ¿Te acordaste?{" "}
          <Link href="/login" className="font-medium text-brand-700 hover:underline">
            Volver a iniciar sesión
          </Link>
        </p>
      </div>
    </main>
  );
}
