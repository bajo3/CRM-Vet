/**
 * Contacto de soporte de la plataforma (el dueño de Vet Simple), configurable con `SUPPORT_WHATSAPP`
 * (número con código de país, ej. 5491112345678). Si no está cargado, las pantallas que lo usan
 * muestran el texto sin link.
 */
export function getSupportWhatsappUrl(message?: string): string | null {
  const digits = (process.env.SUPPORT_WHATSAPP ?? "").replace(/\D/g, "");
  if (!digits) return null;
  return message ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : `https://wa.me/${digits}`;
}
