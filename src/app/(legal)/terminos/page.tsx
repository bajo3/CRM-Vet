import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Términos y condiciones | Vet Simple" };

export default function TerminosPage() {
  return (
    <>
      <h1>Términos y condiciones</h1>
      <p className="text-sm">Última actualización: 9 de diciembre de 2026.</p>

      <p>
        Estos términos regulan el uso de Vet Simple, un sistema online para veterinarias que incluye agenda, fichas de
        clientes y mascotas, historia clínica, documentos, ventas, caja, stock, reserva online de turnos y mensajería por
        WhatsApp. Al registrar una clínica o usar el sistema aceptás estos términos y la{" "}
        <Link href="/privacidad" className="font-medium text-brand-700 hover:underline">política de privacidad</Link>.
      </p>

      <h2>1. Cuenta y equipo</h2>
      <ul>
        <li>Quien registra la clínica es su dueño/a dentro de Vet Simple y responde por las personas que suma al equipo.</li>
        <li>Cada persona es responsable de cuidar su contraseña. Si sospechás que alguien entró a tu cuenta, cambiala y avisanos.</li>
        <li>Los datos que cargás tienen que ser reales y tenés que tener derecho a usarlos.</li>
      </ul>

      <h2>2. Datos de tus clientes</h2>
      <p>
        La clínica es responsable de los datos de sus clientes y mascotas que carga en el sistema, y de contar con su
        consentimiento para registrarlos y contactarlos, incluido el envío de recordatorios por WhatsApp. Vet Simple
        trata esos datos solo por cuenta de la clínica y para prestarle el servicio, como se explica en la política de
        privacidad.
      </p>

      <h2>3. WhatsApp</h2>
      <ul>
        <li>
          La conexión de WhatsApp usa la API oficial de WhatsApp Business de Meta a través de un proveedor (Zernio). Al
          conectarla, la clínica acepta también las condiciones y políticas de WhatsApp Business y de Meta.
        </li>
        <li>No está permitido usar Vet Simple para enviar spam, publicidad no solicitada ni mensajes que incumplan esas políticas.</li>
        <li>
          Meta puede cobrarle directamente a la cuenta de WhatsApp Business de la clínica algunos mensajes (por ejemplo,
          los que se envían fuera de las 24 horas desde el último mensaje del cliente). Esos cargos no los cobra Vet Simple.
        </li>
        <li>
          Meta o el proveedor pueden limitar, demorar o rechazar mensajes. Hacemos lo posible para que lleguen, pero no
          podemos garantizar la entrega de cada mensaje.
        </li>
      </ul>

      <h2>4. Precio y pago</h2>
      <p>
        El precio del servicio y la forma de pago se informan al contratar. Si el pago no se realiza, podemos suspender el
        acceso de la clínica avisando antes. Suspender el acceso no borra los datos.
      </p>

      <h2>5. Uso del servicio</h2>
      <ul>
        <li>Vet Simple es una herramienta de gestión: no reemplaza el criterio profesional del veterinario/a ni da indicaciones médicas.</li>
        <li>No está permitido intentar acceder a datos de otras clínicas, afectar el funcionamiento del sistema ni revender el servicio.</li>
        <li>Podemos suspender una cuenta que incumpla estos términos.</li>
      </ul>

      <h2>6. Disponibilidad y responsabilidad</h2>
      <p>
        Trabajamos para que el sistema esté disponible y los datos estén resguardados, pero puede haber interrupciones por
        mantenimiento o por fallas de los proveedores en los que se apoya (alojamiento, base de datos, WhatsApp). En la
        medida en que la ley lo permita, la responsabilidad de Vet Simple se limita al monto pagado por la clínica en los
        últimos tres meses, y no incluye pérdidas indirectas como lucro cesante.
      </p>

      <h2>7. Baja y datos</h2>
      <p>
        Podés dar de baja la clínica cuando quieras. Antes de la baja te entregamos una copia de tus datos si la pedís.
        Después de la baja los eliminamos en un plazo razonable, salvo lo que debamos conservar por obligación legal.
      </p>

      <h2>8. Cambios</h2>
      <p>
        Podemos actualizar estos términos. Si el cambio es importante, te avisamos dentro del sistema antes de que entre en
        vigencia. Seguir usando Vet Simple después de esa fecha implica aceptar la nueva versión.
      </p>

      <h2>9. Ley aplicable</h2>
      <p>Estos términos se rigen por las leyes de la República Argentina.</p>
    </>
  );
}
