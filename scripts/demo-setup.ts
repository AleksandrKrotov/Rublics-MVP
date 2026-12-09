/**
 * База демо-стенда (deploy/DEPLOY.md, «Демо-стенд»): пользователь rublics_demo, база rublics_demo (её владелец),
 * миграции и seed справочников в ней. Идемпотентно; запускается сервисом migrate после основной базы и метрик:
 *   pnpm demo:setup
 * Нужны DATABASE_URL (владелец основной базы — суперпользователь контейнера), DEMO_DB_PASSWORD, DEMO_ENABLED=1.
 * Без DEMO_ENABLED=1 или пароля — пропускает (демо выключено). Основная база и база метрик пользователю демо закрыты
 * (REVOKE CONNECT FROM PUBLIC): он видит только свою.
 */
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { DEMO_DB_SUFFIX } from "@/lib/demo/guard";

const ROLE = "rublics_demo";
const DB_NAME = ROLE;
const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;

const adminUrl = process.env.DATABASE_URL;
const password = process.env.DEMO_DB_PASSWORD;
const demoDomain = process.env.DEMO_DOMAIN?.trim() || "demo.localhost";

function skip(reason: string): never {
  console.log(`demo-setup: ${reason} — база демо не настраивается`);
  process.exit(0);
}

async function setupDatabase(admin: string, pass: string) {
  if (!IDENT.test(ROLE) || !DB_NAME.endsWith(DEMO_DB_SUFFIX)) throw new Error("Недопустимое имя базы демо");
  const client = new Client({ connectionString: admin });
  await client.connect();
  try {
    const mainDb = (await client.query<{ db: string }>("SELECT current_database() AS db")).rows[0].db;
    if (mainDb === DB_NAME) throw new Error("DATABASE_URL уже указывает на базу демо — нужен владелец основной базы");
    const lit = client.escapeLiteral(pass);
    const hasRole = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [ROLE]);
    // Пароль — из .env: при каждом запуске приводим к нему. Никаких лишних прав.
    await client.query(
      `${hasRole.rowCount ? "ALTER" : "CREATE"} ROLE ${ROLE} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD ${lit}`,
    );
    const hasDb = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [DB_NAME]);
    if (!hasDb.rowCount) await client.query(`CREATE DATABASE ${DB_NAME} OWNER ${ROLE}`);
    else await client.query(`ALTER DATABASE ${DB_NAME} OWNER TO ${ROLE}`);
    await client.query(`REVOKE CONNECT, TEMPORARY ON DATABASE ${DB_NAME} FROM PUBLIC`);
    // Основная база: подключается только её владелец (то же делает metrics:setup; повтор безопасен)
    await client.query(`REVOKE CONNECT, TEMPORARY ON DATABASE "${mainDb.replace(/"/g, '""')}" FROM PUBLIC`);
  } finally {
    await client.end();
  }
  const url = new URL(admin);
  url.username = ROLE;
  url.password = pass;
  url.pathname = `/${DB_NAME}`;
  return url.toString();
}

function run(args: string[], env: NodeJS.ProcessEnv) {
  const r = spawnSync("pnpm", args, { stdio: "inherit", env });
  if (r.status !== 0) throw new Error(`pnpm ${args.join(" ")} завершился с кодом ${r.status}`);
}

async function main() {
  if (!adminUrl) {
    console.error("demo-setup: нет DATABASE_URL");
    process.exit(1);
  }
  if (process.env.DEMO_ENABLED?.trim() !== "1") skip("DEMO_ENABLED не равен 1");
  if (!password) skip("DEMO_DB_PASSWORD не задан");

  const demoUrl = await setupDatabase(adminUrl, password);
  // Только переменные, нужные миграциям и seed: секреты основной базы и метрик в процесс демо не попадают
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: demoUrl,
    DEMO_MODE: "1",
    DOMAIN: demoDomain,
    BETTER_AUTH_URL: `https://${demoDomain}`,
  };
  run(["prisma", "migrate", "deploy"], env);
  run(["db:seed"], env);
  console.log(`demo-setup: база ${DB_NAME} готова (миграции и справочники)`);
}

main().catch((e) => {
  console.error("demo-setup: ошибка:", e instanceof Error ? e.message : e);
  process.exit(1);
});
