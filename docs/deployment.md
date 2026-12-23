# Despliegue de CRM Vet

## Arquitectura productiva

| Componente | Plataforma | Responsabilidad |
| --- | --- | --- |
| Web Next.js | Vercel | Panel, autenticación, webhook de Zernio y Server Actions |
| PostgreSQL | Supabase | Datos multiempresa, turnos, historia clínica y mensajería |
| Envío automático | `pg_cron` de Supabase → `/api/cron/mensajes` | Recordatorios, mensajes programados y barrido de reintentos de la outbox |
| WhatsApp | Zernio (Meta Cloud API) | Envío y recepción por el número oficial de cada clínica |

## Vercel

Variables de producción requeridas:

- `DATABASE_URL`: usar el pooler transaccional de Supabase (puerto 6543) con `pgbouncer=true&connection_limit=1` para evitar agotar conexiones en funciones serverless.
- `SESSION_SECRET`: secreto largo y aleatorio para firmar cookies.
- `APP_URL`: URL canónica del CRM.
- `ZERNIO_API_KEY`: API key server-side de Zernio.
- `ZERNIO_WEBHOOK_SECRET`: secreto con el que Zernio firma los webhooks.
- `CRON_SECRET`: protege `/api/cron/mensajes`.

El proyecto está conectado a la rama `main`. Cada push genera un nuevo deployment. Antes de promover cambios, ejecutar las cuatro verificaciones documentadas en el README.

Las migraciones no corren en el build: aplicarlas con `npx prisma migrate deploy`. Si una migración elimina columnas que el código anterior todavía usa, aplicarla recién después de que el deploy nuevo esté activo.

## Envío automático (recordatorios, programados y reintentos)

`GET /api/cron/mensajes` hace una vuelta completa de envíos. Lo llama cada 5 minutos un job de `pg_cron` en Supabase (el plan Hobby de Vercel solo permite tareas diarias). Activación, una sola vez:

1. Generar un secreto largo y aleatorio y cargarlo en Vercel (producción) como `CRON_SECRET`. Redeployar.
2. Con ese mismo `CRON_SECRET` en el entorno: `npm run cron:mensajes -- https://<url pública del CRM>`.

Para saber si está corriendo: la fila `mensajes` de `Heartbeat` se actualiza en cada vuelta, y `cron.job_run_details` guarda el historial del job.

Alternativa: `npm run start:reminders` (`worker/reminders.ts`) hace lo mismo como proceso persistente, con `REMINDER_PROVIDER=outbox`, `DATABASE_URL` y `ZERNIO_API_KEY`; `railway.reminders.toml` lo deja listo para Railway. No correr los dos a la vez.

## Conexión del WhatsApp de una clínica

1. Iniciar sesión como OWNER o ADMIN.
2. Abrir **Configuración** y tocar **Conectar WhatsApp**.
3. Completar el Embedded Signup de Meta con la cuenta que administra el negocio.
4. Al volver al CRM, la tarjeta **Canal de WhatsApp** muestra el número conectado.

El webhook se registra una sola vez para toda la plataforma, con la versión actual del CRM ya desplegada: `npm run zernio:webhook -- <url pública del CRM>`. El script lo crea en formato v2, manda un evento de prueba y, solo si el CRM lo acepta, borra el webhook v1 anterior. Los eventos de un webhook v1 se rechazan con 401.

## Verificación posterior

1. Enviar `turno` desde otro teléfono al número de la clínica.
2. Confirmar que la conversación aparece en Mensajes y que el bot responde.
3. Tomar la conversación y enviar una respuesta humana.
4. Verificar en Vercel que `/api/whatsapp/zernio/webhook` no registre errores.

## Rotación de secretos

Si un token o contraseña aparece en un chat, log o captura, rotarlo en el proveedor correspondiente y actualizar Vercel (y volver a correr `npm run cron:mensajes` si es `CRON_SECRET`). Nunca reutilizar el secreto de desarrollo en producción.
