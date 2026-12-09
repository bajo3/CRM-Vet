"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { registerClinicSchema, type RegisterClinicInput } from "@/lib/validation/clinic-registration";
import { registerClinic } from "@/lib/actions/clinic-registration";

export function RegistrationForm() {
  const [isPending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const router = useRouter();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterClinicInput>({
    resolver: zodResolver(registerClinicSchema),
    defaultValues: { clinicName: "", clinicPhone: "", name: "", email: "", password: "", confirmPassword: "", acceptTerms: false },
  });

  const onSubmit = (data: RegisterClinicInput) => {
    setFormError(null);
    startTransition(async () => {
      const result = await registerClinic(data);
      if (!result.ok) {
        setFormError(result.message);
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) {
            setError(field as keyof RegisterClinicInput, { message });
          }
        }
        return;
      }
      // La clínica queda activa y con la sesión abierta: directo al panel, con la guía de inicio.
      router.replace("/?bienvenida=1");
      router.refresh();
    });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div>
        <label htmlFor="registro-1" className="mb-1.5 block text-sm font-medium text-slate-700">Nombre de la clínica</label>
        <input
          id="registro-1"
          className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-400"
          placeholder="Veterinaria San Martín"
          {...register("clinicName")}
        />
        {errors.clinicName && <p className="mt-1 text-xs text-rose-600">{errors.clinicName.message}</p>}
      </div>

      <div>
        <label htmlFor="registro-2" className="mb-1.5 block text-sm font-medium text-slate-700">Teléfono de la clínica (opcional)</label>
        <input
          id="registro-2"
          className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-400"
          placeholder="+54 9 11 1234-5678"
          {...register("clinicPhone")}
        />
        {errors.clinicPhone && <p className="mt-1 text-xs text-rose-600">{errors.clinicPhone.message}</p>}
      </div>

      <hr className="border-slate-100" />

      <div>
        <label htmlFor="registro-3" className="mb-1.5 block text-sm font-medium text-slate-700">Tu nombre y apellido</label>
        <input
          id="registro-3"
          className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-400"
          placeholder="Julia Pérez"
          {...register("name")}
        />
        {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
      </div>

      <div>
        <label htmlFor="registro-4" className="mb-1.5 block text-sm font-medium text-slate-700">Tu correo</label>
        <input
          id="registro-4"
          type="email"
          autoComplete="email"
          className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-400"
          placeholder="vos@clinica.com"
          {...register("email")}
        />
        {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
      </div>

      <div>
        <label htmlFor="registro-5" className="mb-1.5 block text-sm font-medium text-slate-700">Contraseña</label>
        <input
          id="registro-5"
          type="password"
          autoComplete="new-password"
          placeholder="Mínimo 8 caracteres"
          className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-400"
          {...register("password")}
        />
        {errors.password && <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>}
      </div>

      <div>
        <label htmlFor="registro-6" className="mb-1.5 block text-sm font-medium text-slate-700">Repetir contraseña</label>
        <input
          id="registro-6"
          type="password"
          autoComplete="new-password"
          className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-400"
          {...register("confirmPassword")}
        />
        {errors.confirmPassword && <p className="mt-1 text-xs text-rose-600">{errors.confirmPassword.message}</p>}
      </div>

      <div>
        <label htmlFor="registro-7" className="flex items-start gap-2.5 text-sm leading-5 text-slate-600">
          <input id="registro-7" type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand-600" {...register("acceptTerms")} />
          <span>
            Acepto los{" "}
            <Link href="/terminos" target="_blank" className="font-medium text-brand-700 hover:underline">términos y condiciones</Link>{" "}
            y la{" "}
            <Link href="/privacidad" target="_blank" className="font-medium text-brand-700 hover:underline">política de privacidad</Link>.
          </span>
        </label>
        {errors.acceptTerms && <p className="mt-1 text-xs text-rose-600">{errors.acceptTerms.message}</p>}
      </div>

      {formError && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{formError}</p>}

      <button
        type="submit"
        disabled={isPending}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 text-sm font-medium text-white shadow-sm shadow-brand-200 disabled:opacity-60"
      >
        {isPending && <Loader2 size={16} className="animate-spin" />}
        Crear mi cuenta y entrar
      </button>
    </form>
  );
}
