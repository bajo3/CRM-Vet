import "dotenv/config";
import { getPrisma } from "../src/lib/prisma";

/**
 * Programa (o actualiza) en Supabase el job de pg_cron que cada 5 minutos llama a
 * `/api/cron/mensajes`. El secreto se guarda en Vault, no en el texto del job.
 *
 * Uso: CRON_SECRET=<el mismo valor que en Vercel> npm run cron:mensajes -- https://<url pública del CRM>
 */
const JOB_NAME = "crm-vet-mensajes";
const SECRET_NAME = "crm_vet_cron_secret";

async function main() {
  const secret = process.env.CRON_SECRET;
  const origin = process.argv[2] ? new URL(process.argv[2]).origin : null;
  if (!secret || !origin?.startsWith("https://")) throw new Error("Falta CRON_SECRET o la URL pública (https) del CRM.");
  const url = `${origin}/api/cron/mensajes`;

  const prisma = getPrisma();
  await prisma.$executeRawUnsafe("create extension if not exists pg_cron");
  await prisma.$executeRawUnsafe("create extension if not exists pg_net");

  const existing = await prisma.$queryRaw<{ id: string }[]>`select id::text from vault.secrets where name = ${SECRET_NAME}`;
  if (existing[0]) await prisma.$queryRaw`select vault.update_secret(${existing[0].id}::uuid, ${secret})::text`;
  else await prisma.$queryRaw`select vault.create_secret(${secret}, ${SECRET_NAME})::text`;

  const command = `select net.http_get(
    url := '${url}',
    headers := jsonb_build_object('authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = '${SECRET_NAME}')),
    timeout_milliseconds := 60000
  )`;
  await prisma.$queryRaw`select cron.schedule(${JOB_NAME}, '*/5 * * * *', ${command})::text`;
  console.log(`Listo: ${JOB_NAME} llama a ${url} cada 5 minutos.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => getPrisma().$disconnect());
