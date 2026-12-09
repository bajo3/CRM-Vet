import type { Metadata } from "next";

export const metadata: Metadata = { title: "Política de privacidad | Vet Simple" };

export default function PrivacidadPage() {
  return (
    <>
      <h1>Política de privacidad</h1>
      <p className="text-sm">Última actualización: 9 de diciembre de 2026.</p>

      <p>
        Esta política explica qué datos trata Vet Simple, para qué y cómo podés ejercer tus derechos, de acuerdo con la Ley
        25.326 de Protección de los Datos Personales de la República Argentina.
      </p>

      <h2>1. Qué datos tratamos</h2>
      <ul>
        <li>
          <strong className="text-slate-800">De las personas que usan el sistema</strong> (dueños/as y equipo de cada
          clínica): nombre, correo, contraseña (guardada cifrada, nadie puede leerla), rol y matrícula si la cargan.
        </li>
        <li>
          <strong className="text-slate-800">De los clientes de cada clínica y sus mascotas</strong>, cargados por la
          clínica: nombre, teléfono, correo, datos de las mascotas, historia clínica, turnos, ventas y los mensajes de
          WhatsApp intercambiados con la clínica.
        </li>
        <li>
          <strong className="text-slate-800">Datos técnicos</strong> mínimos para que el sistema funcione y sea seguro,
          como la dirección IP para limitar intentos de acceso.
        </li>
      </ul>

      <h2>2. Quién es responsable</h2>
      <p>
        Cada clínica es responsable de los datos de sus clientes y mascotas. Vet Simple los trata por cuenta de la
        clínica, solo para prestarle el servicio, y no los usa para otros fines, no los vende ni los comparte con otras
        clínicas. Los datos de cada clínica están separados de los de las demás.
      </p>

      <h2>3. Para qué los usamos</h2>
      <ul>
        <li>Dar acceso al sistema y mantener la cuenta segura.</li>
        <li>Mostrar y guardar la información que carga la clínica (agenda, fichas, historia clínica, ventas, documentos).</li>
        <li>Enviar y recibir los mensajes de WhatsApp de la clínica: respuestas, turnos y recordatorios.</li>
        <li>Brindar soporte cuando la clínica lo pide.</li>
      </ul>

      <h2>4. Con quién se comparten</h2>
      <p>Para funcionar, Vet Simple se apoya en proveedores que procesan datos siguiendo nuestras instrucciones:</p>
      <ul>
        <li>Vercel (alojamiento de la aplicación).</li>
        <li>Supabase (base de datos, alojada en San Pablo, Brasil).</li>
        <li>Railway (procesos que envían los recordatorios programados).</li>
        <li>Zernio y Meta / WhatsApp (envío y recepción de mensajes de WhatsApp).</li>
      </ul>
      <p>
        Algunos de estos proveedores procesan datos fuera de la Argentina. No compartimos datos con nadie más, salvo que
        una autoridad competente lo exija por ley.
      </p>

      <h2>5. Cuánto tiempo los guardamos</h2>
      <p>
        Mientras la clínica use el servicio. Si la clínica se da de baja, eliminamos sus datos en un plazo razonable,
        salvo lo que debamos conservar por obligación legal.
      </p>

      <h2>6. Seguridad</h2>
      <p>
        Las conexiones van cifradas, las contraseñas se guardan cifradas y cada rol del equipo accede solo a lo que le
        corresponde, verificado en el servidor en cada acción.
      </p>

      <h2>7. Tus derechos</h2>
      <p>
        Podés pedir acceso, rectificación, actualización o supresión de tus datos. Si sos cliente de una veterinaria,
        hacelo directamente con esa clínica, que es la responsable de tus datos; si sos usuario/a del sistema, escribinos.
        El derecho de acceso puede ejercerse en forma gratuita a intervalos no inferiores a seis meses, salvo que se
        acredite un interés legítimo (art. 14, inc. 3, Ley 25.326).
      </p>
      <p>
        La Agencia de Acceso a la Información Pública, en su carácter de órgano de control de la Ley 25.326, tiene la
        atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por
        incumplimiento de las normas vigentes en materia de protección de datos personales.
      </p>
    </>
  );
}
