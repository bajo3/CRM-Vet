import Link from "next/link";
import { PawPrint } from "lucide-react";
import { getSupportWhatsappUrl } from "@/lib/support";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  const supportUrl = getSupportWhatsappUrl();

  return (
    <main className="min-h-screen bg-background text-slate-900">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-6 sm:px-7">
        <Link href="/bienvenida" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-brand-600 text-white shadow-sm shadow-brand-200">
            <PawPrint size={18} />
          </span>
          <span className="font-semibold">Vet Simple</span>
        </Link>
        <nav className="flex gap-4 text-sm text-slate-500">
          <Link href="/terminos" className="hover:text-brand-700">Términos</Link>
          <Link href="/privacidad" className="hover:text-brand-700">Privacidad</Link>
        </nav>
      </header>
      <article className="mx-auto max-w-3xl px-4 pb-16 sm:px-7 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:tracking-tight sm:[&_h1]:text-3xl [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:mt-1.5 [&_p]:mt-3 [&_p]:leading-7 [&_p]:text-slate-600 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_ul]:leading-7 [&_ul]:text-slate-600">
        {children}
        <h2>Contacto</h2>
        <p>
          Para cualquier consulta sobre estos documentos o sobre tus datos,{" "}
          {supportUrl ? (
            <a href={supportUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 hover:underline">
              escribinos por WhatsApp
            </a>
          ) : (
            "escribinos por los canales por los que contrataste el servicio"
          )}
          .
        </p>
      </article>
    </main>
  );
}
