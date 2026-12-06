// Настройка базы metrics в том же PostgreSQL (идемпотентно, запускает сервис migrate):
// база, пользователи metrics_writer (пишет worker) и metrics_reader (только чтение, для Grafana), таблицы, права.
// Основная база закрыта для всех, кроме её владельца: REVOKE CONNECT FROM PUBLIC.

import { Client } from "pg";
import { METRICS_SCHEMA } from "./store";

export type MetricsSetup = {
  /** Подключение к основной базе под её владельцем (суперпользователь контейнера). */
  adminUrl: string;
  dbName: string;
  writer: { role: string; password: string };
  reader: { role: string; password: string };
};

const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;

export async function setupMetricsDatabase(s: MetricsSetup) {
  for (const name of [s.dbName, s.writer.role, s.reader.role]) {
    if (!IDENT.test(name)) throw new Error(`Недопустимое имя: ${name}`);
  }
  const admin = new Client({ connectionString: s.adminUrl });
  await admin.connect();
  let mainDb: string;
  try {
    mainDb = (await admin.query<{ db: string }>("SELECT current_database() AS db")).rows[0].db;
    const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [s.dbName]);
    if (!exists.rowCount) await admin.query(`CREATE DATABASE ${s.dbName}`);

    for (const { role, password } of [s.writer, s.reader]) {
      const has = await admin.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
      const lit = admin.escapeLiteral(password);
      // Пароль — из .env: при каждом запуске приводим к нему
      await admin.query(
        has.rowCount
          ? `ALTER ROLE ${role} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ${lit}`
          : `CREATE ROLE ${role} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ${lit}`,
      );
    }
    await admin.query(`ALTER ROLE ${s.reader.role} SET default_transaction_read_only = on`);
    // Основная база: подключаться может только владелец (у PUBLIC право CONNECT по умолчанию есть)
    await admin.query(`REVOKE CONNECT, TEMPORARY ON DATABASE "${mainDb.replace(/"/g, '""')}" FROM PUBLIC`);
    await admin.query(`REVOKE CONNECT, TEMPORARY ON DATABASE ${s.dbName} FROM PUBLIC`);
    await admin.query(`GRANT CONNECT ON DATABASE ${s.dbName} TO ${s.writer.role}, ${s.reader.role}`);
  } finally {
    await admin.end();
  }

  const url = new URL(s.adminUrl);
  url.pathname = `/${s.dbName}`;
  const metricsDb = new Client({ connectionString: url.toString() });
  await metricsDb.connect();
  try {
    await metricsDb.query("REVOKE CREATE ON SCHEMA public FROM PUBLIC");
    await metricsDb.query(METRICS_SCHEMA);
    await metricsDb.query(`GRANT USAGE ON SCHEMA public TO ${s.writer.role}, ${s.reader.role}`);
    await metricsDb.query(`GRANT SELECT, INSERT, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public TO ${s.writer.role}`);
    await metricsDb.query(`GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${s.reader.role}`);
    await metricsDb.query(`REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM ${s.reader.role}`);
  } finally {
    await metricsDb.end();
  }
  return { mainDb };
}

/** Строка подключения пользователя к базе metrics на том же сервере. */
export function metricsUrl(adminUrl: string, dbName: string, role: string, password: string): string {
  const url = new URL(adminUrl);
  url.username = role;
  url.password = password;
  url.pathname = `/${dbName}`;
  return url.toString();
}
