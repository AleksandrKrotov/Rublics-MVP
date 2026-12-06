// База metrics (docs/metrics.md): только агрегаты — ни почты, ни ников, ни id игроков.
// Пишет worker под metrics_writer; Grafana читает под metrics_reader. Схема — METRICS_SCHEMA (создаёт scripts/metrics-setup.ts).
// Пересчёт заменяет все таблицы целиком в одной транзакции (DELETE + INSERT под advisory lock):
// повторный запуск даёт то же самое, worker и ручной пересчёт не накладываются, Grafana видит старые данные до COMMIT.

import { Client } from "pg";
import type { MetricsResult, Segment } from "./compute";

export const METRICS_TABLES = [
  "meta",
  "activity_daily",
  "north_star_weekly",
  "retention_cohorts",
  "funnel_daily",
  "ttfv",
  "completion",
  "completion_steps",
  "test_scores",
  "pro_behavior",
] as const;

export const METRICS_SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key text PRIMARY KEY, value text NOT NULL);
CREATE TABLE IF NOT EXISTS activity_daily (
  day date NOT NULL, segment_type text NOT NULL, segment text NOT NULL,
  dau int NOT NULL, wau int NOT NULL, mau int NOT NULL, stickiness numeric,
  PRIMARY KEY (day, segment_type, segment));
CREATE TABLE IF NOT EXISTS north_star_weekly (
  week_start date NOT NULL, segment_type text NOT NULL, segment text NOT NULL,
  actions int NOT NULL, active_players int NOT NULL, per_active numeric,
  PRIMARY KEY (week_start, segment_type, segment));
CREATE TABLE IF NOT EXISTS retention_cohorts (
  cohort_day date NOT NULL, segment_type text NOT NULL, segment text NOT NULL, day_n int NOT NULL,
  cohort_size int NOT NULL, retained int, rate numeric,
  PRIMARY KEY (cohort_day, segment_type, segment, day_n));
CREATE TABLE IF NOT EXISTS funnel_daily (
  day date NOT NULL, step_order int NOT NULL, step text NOT NULL, players int,
  PRIMARY KEY (day, step_order));
CREATE TABLE IF NOT EXISTS ttfv (
  segment_type text NOT NULL, segment text NOT NULL, event text NOT NULL, is_target boolean NOT NULL,
  target_minutes int NOT NULL, players int NOT NULL, reached int NOT NULL, median_minutes numeric,
  within_target int NOT NULL, within_target_share numeric,
  PRIMARY KEY (segment_type, segment, event));
CREATE TABLE IF NOT EXISTS completion (
  kind text NOT NULL, segment_type text NOT NULL, segment text NOT NULL,
  started int NOT NULL, completed int NOT NULL, rate numeric,
  PRIMARY KEY (kind, segment_type, segment));
CREATE TABLE IF NOT EXISTS completion_steps (
  block_order int NOT NULL, block text NOT NULL, step_order int NOT NULL, step text NOT NULL, kind text NOT NULL,
  started int NOT NULL, completed int NOT NULL, rate numeric,
  PRIMARY KEY (block_order, step_order));
CREATE TABLE IF NOT EXISTS test_scores (
  block_order int NOT NULL, block text NOT NULL, step_order int NOT NULL, step text NOT NULL,
  segment_type text NOT NULL, segment text NOT NULL, attempts int NOT NULL, avg_score_pct numeric,
  PRIMARY KEY (block_order, step_order, segment_type, segment));
CREATE TABLE IF NOT EXISTS pro_behavior (
  segment_type text NOT NULL, segment text NOT NULL, block1_passed int NOT NULL,
  pro_stop_orders int NOT NULL, pro_portfolio int NOT NULL, pro_any int NOT NULL, rate numeric,
  PRIMARY KEY (segment_type, segment));
`;

/** Первичные ключи таблиц (как в METRICS_SCHEMA): дубль ловим до записи с понятной ошибкой. */
export const METRICS_KEYS: Record<(typeof METRICS_TABLES)[number], string[]> = {
  meta: ["key"],
  activity_daily: ["day", "segment_type", "segment"],
  north_star_weekly: ["week_start", "segment_type", "segment"],
  retention_cohorts: ["cohort_day", "segment_type", "segment", "day_n"],
  funnel_daily: ["day", "step_order"],
  ttfv: ["segment_type", "segment", "event"],
  completion: ["kind", "segment_type", "segment"],
  completion_steps: ["block_order", "step_order"],
  test_scores: ["block_order", "step_order", "segment_type", "segment"],
  pro_behavior: ["segment_type", "segment"],
};

/** Advisory lock пересчёта метрик (pg_advisory_xact_lock): один пересчёт за раз. */
export const METRICS_LOCK_KEY = 724001;

type Row = unknown[];

/** Ключи без NULL и без повторов — иначе ошибка с таблицей и ключом (без данных игроков: в строках только агрегаты). */
export function assertUniqueKeys(table: keyof typeof METRICS_KEYS, columns: string[], rows: Row[]) {
  const idx = METRICS_KEYS[table].map((k) => columns.indexOf(k));
  if (idx.some((i) => i < 0)) throw new Error(`metrics: у ${table} нет колонки ключа`);
  const seen = new Set<string>();
  for (const r of rows) {
    const key = idx.map((i) => r[i]);
    if (key.some((v) => v === null || v === undefined)) throw new Error(`metrics: ${table} — пустое поле ключа ${JSON.stringify(key)}`);
    const k = JSON.stringify(key.map((v) => (v instanceof Date ? v.toISOString() : v)));
    if (seen.has(k)) throw new Error(`metrics: ${table} — повтор ключа ${k}`);
    seen.add(k);
  }
}

async function insertRows(client: Client, table: keyof typeof METRICS_KEYS, columns: string[], rows: Row[]) {
  assertUniqueKeys(table, columns, rows);
  const chunk = Math.max(1, Math.floor(5000 / columns.length));
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const values: unknown[] = [];
    const tuples = part.map((r) => `(${r.map((v) => (values.push(v), `$${values.length}`)).join(",")})`);
    await client.query(`INSERT INTO ${table} (${columns.join(",")}) VALUES ${tuples.join(",")}`, values);
  }
}

const seg = (s: Segment) => [s.type, s.name];

export async function writeMetrics(connectionString: string, result: MetricsResult, meta: Record<string, string>) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query("BEGIN");
    // Пересчёты не накладываются друг на друга (worker и ручная команда): второй ждёт COMMIT первого
    await client.query("SELECT pg_advisory_xact_lock($1)", [METRICS_LOCK_KEY]);
    // DELETE, а не TRUNCATE: TRUNCATE берёт ACCESS EXCLUSIVE и блокирует чтение Grafana на время пересчёта
    for (const t of METRICS_TABLES) await client.query(`DELETE FROM ${t}`);
    await insertRows(client, "meta", ["key", "value"], Object.entries(meta));
    await insertRows(
      client,
      "activity_daily",
      ["day", "segment_type", "segment", "dau", "wau", "mau", "stickiness"],
      result.activity.map((r) => [r.day, ...seg(r.segment), r.dau, r.wau, r.mau, r.stickiness]),
    );
    await insertRows(
      client,
      "north_star_weekly",
      ["week_start", "segment_type", "segment", "actions", "active_players", "per_active"],
      result.northStar.map((r) => [r.weekStart, ...seg(r.segment), r.actions, r.activePlayers, r.perActive]),
    );
    await insertRows(
      client,
      "retention_cohorts",
      ["cohort_day", "segment_type", "segment", "day_n", "cohort_size", "retained", "rate"],
      result.retention.map((r) => [r.cohortDay, ...seg(r.segment), r.dayN, r.cohortSize, r.retained, r.rate]),
    );
    await insertRows(
      client,
      "funnel_daily",
      ["day", "step_order", "step", "players"],
      result.funnel.map((r) => [r.day, r.stepOrder, r.step, r.players]),
    );
    await insertRows(
      client,
      "ttfv",
      ["segment_type", "segment", "event", "is_target", "target_minutes", "players", "reached", "median_minutes", "within_target", "within_target_share"],
      result.ttfv.map((r) => [...seg(r.segment), r.event, r.isTarget, r.targetMinutes, r.players, r.reached, r.medianMinutes, r.withinTarget, r.withinTargetShare]),
    );
    await insertRows(
      client,
      "completion",
      ["kind", "segment_type", "segment", "started", "completed", "rate"],
      result.completion.totals.map((r) => [r.kind, ...seg(r.segment), r.started, r.completed, r.rate]),
    );
    await insertRows(
      client,
      "completion_steps",
      ["block_order", "block", "step_order", "step", "kind", "started", "completed", "rate"],
      result.completion.steps.map((r) => [r.blockOrder, r.block, r.stepOrder, r.step, r.kind, r.started, r.completed, r.rate]),
    );
    await insertRows(
      client,
      "test_scores",
      ["block_order", "block", "step_order", "step", "segment_type", "segment", "attempts", "avg_score_pct"],
      result.testScores.map((r) => [r.blockOrder, r.block, r.stepOrder, r.step, ...seg(r.segment), r.attempts, r.avgScorePct]),
    );
    await insertRows(
      client,
      "pro_behavior",
      ["segment_type", "segment", "block1_passed", "pro_stop_orders", "pro_portfolio", "pro_any", "rate"],
      result.pro.map((r) => [...seg(r.segment), r.block1Passed, r.proStopOrders, r.proPortfolio, r.proAny, r.rate]),
    );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
}
