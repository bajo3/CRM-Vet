"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, KeyRound, Loader2, MessageCircle, X } from "lucide-react";
import { approveClinic, rejectClinic, resetOwnerPassword } from "@/lib/actions/platform-admin";

type ClinicRow = {
  id: string;
  name: string;
  phone: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  statusReason: string | null;
  createdAt: string;
  ownerName: string | null;
  ownerEmail: string | null;
  whatsappConnected: boolean;
};

export function PendingClinicRow({ clinic }: { clinic: ClinicRow }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showReject, setShowReject] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const onApprove = () => {
    setError(null);
    startTransition(async () => {
      const result = await approveClinic({ clinicId: clinic.id });
      if (!result.ok) { setError(result.message); return; }
      router.refresh();
    });
  };

  const onReject = () => {
    setError(null);
    startTransition(async () => {
      const result = await rejectClinic({ clinicId: clinic.id, reason: reason.trim() || undefined });
      if (!result.ok) { setError(result.message); return; }
      router.refresh();
    });
  };

  return (
    <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{clinic.name}</p>
          <p className="truncate text-sm text-slate-500">
            {clinic.ownerName} · {clinic.ownerEmail}
          </p>
          {clinic.phone && <p className="text-xs text-slate-400">{clinic.phone}</p>}
          <p className="mt-1 text-xs text-slate-400">Solicitado el {new Date(clinic.createdAt).toLocaleDateString("es-AR")}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={onApprove}
            disabled={isPending}
            className="flex h-9 items-center gap-1.5 rounded-xl bg-brand-600 px-3 text-xs font-semibold text-white disabled:opacity-60"
          >
            {isPending ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            Aprobar
          </button>
          <button
            type="button"
            onClick={() => setShowReject((value) => !value)}
            disabled={isPending}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
          >
            <X size={14} />
            Rechazar
          </button>
        </div>
      </div>
      {showReject && (
        <div className="rounded-xl bg-slate-50 p-3">
          <label className="mb-1 block text-xs font-medium text-slate-600">Motivo (opcional, se le muestra a quien se registró)</label>
          <div className="flex gap-2">
            <input
              aria-label="Motivo del rechazo"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-400"
              placeholder="Ej: no pudimos verificar los datos de la clínica"
            />
            <button
              type="button"
              onClick={onReject}
              disabled={isPending}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white disabled:opacity-50"
            >
              {isPending && <Loader2 size={13} className="animate-spin" />}
              Confirmar rechazo
            </button>
          </div>
        </div>
      )}
      {error && <p className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-700">{error}</p>}
    </div>
  );
}

export function DecidedClinicRow({ clinic }: { clinic: ClinicRow }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [showSuspend, setShowSuspend] = useState(false);
  const [reason, setReason] = useState("");

  const onSuspend = () => {
    setError(null);
    startTransition(async () => {
      const result = await rejectClinic({ clinicId: clinic.id, reason: reason.trim() || undefined });
      if (!result.ok) { setError(result.message); return; }
      setShowSuspend(false);
      router.refresh();
    });
  };

  const onApprove = () => {
    setError(null);
    startTransition(async () => {
      const result = await approveClinic({ clinicId: clinic.id });
      if (!result.ok) { setError(result.message); return; }
      router.refresh();
    });
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{clinic.name}</p>
          <p className="truncate text-sm text-slate-500">
            {clinic.ownerName} · {clinic.ownerEmail}
          </p>
          {clinic.status === "REJECTED" && clinic.statusReason && (
            <p className="mt-1 text-xs text-rose-600">Motivo: {clinic.statusReason}</p>
          )}
          {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${clinic.status === "APPROVED" ? "bg-brand-50 text-brand-700" : "bg-rose-50 text-rose-700"}`}>
            {clinic.status === "APPROVED" ? "Activa" : "Suspendida"}
          </span>
          {clinic.status === "APPROVED" && !showSuspend && (
            <button
              type="button"
              onClick={() => setShowSuspend(true)}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
            >
              <X size={13} />
              Suspender
            </button>
          )}
          {clinic.status === "REJECTED" && (
            <button
              type="button"
              onClick={onApprove}
              disabled={isPending}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60"
            >
              {isPending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
              Reactivar
            </button>
          )}
        </div>
      </div>
      {showSuspend && (
        <div className="mt-3 rounded-xl bg-slate-50 p-3">
          <p className="mb-2 text-xs text-slate-600">Nadie de esta clínica va a poder entrar hasta que la reactives. No se borra ningún dato.</p>
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Motivo de la suspensión"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Motivo (opcional, se le muestra al intentar entrar)"
              className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-400"
            />
            <button
              type="button"
              onClick={onSuspend}
              disabled={isPending}
              className="flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {isPending && <Loader2 size={13} className="animate-spin" />}
              Confirmar
            </button>
            <button
              type="button"
              onClick={() => setShowSuspend(false)}
              className="flex h-9 items-center rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-white"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      {clinic.status === "APPROVED" && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <MessageCircle size={13} />
            WhatsApp: {clinic.whatsappConnected ? "conectado (oficial vía Zernio)" : "sin conectar"}
          </p>
          <OwnerPasswordReset clinicId={clinic.id} ownerName={clinic.ownerName} />
        </div>
      )}
    </div>
  );
}

/** El dueño/a se olvidó la contraseña: se le genera una temporal para dictársela (se muestra una sola vez). */
function OwnerPasswordReset({ clinicId, ownerName }: { clinicId: string; ownerName: string | null }) {
  const [isPending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<{ tempPassword: string; ownerEmail: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onReset = () => {
    setError(null);
    startTransition(async () => {
      const response = await resetOwnerPassword({ clinicId });
      setConfirming(false);
      if (!response.ok) { setError(response.message); return; }
      setResult({ tempPassword: response.tempPassword, ownerEmail: response.ownerEmail });
    });
  };

  if (result) {
    return (
      <div className="w-full rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
        <p>
          Contraseña temporal de <span className="font-medium">{result.ownerEmail}</span>:{" "}
          <code className="rounded bg-white px-1.5 py-0.5 font-mono text-sm font-semibold">{result.tempPassword}</code>
        </p>
        <p className="mt-1 text-amber-800">Pasásela a la persona y pedile que la cambie desde Mi cuenta. No se vuelve a mostrar.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {error && <span className="text-xs text-rose-600">{error}</span>}
      {confirming ? (
        <>
          <span className="text-xs text-slate-600">¿Cambiar la contraseña de {ownerName ?? "el dueño/a"}?</span>
          <button
            type="button"
            onClick={onReset}
            disabled={isPending}
            className="flex h-8 items-center gap-1.5 rounded-lg bg-brand-600 px-2.5 text-xs font-semibold text-white disabled:opacity-60"
          >
            {isPending && <Loader2 size={13} className="animate-spin" />}
            Sí, generar
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="flex h-8 items-center rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            Cancelar
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <KeyRound size={13} />
          Restablecer contraseña del dueño/a
        </button>
      )}
    </div>
  );
}
