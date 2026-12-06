// Пересчёт метрик (docs/metrics.md): факты из основной базы → агрегаты → база metrics.
// Запускают worker (раз в сутки ночью, metrics.refreshTimeMsk) и scripts/metrics-refresh.ts.

import { metrics as cfg } from "@/config/economy";
import type { Db } from "@/lib/db-client";
import { computeAll } from "./compute";
import { loadFacts } from "./load";
import { writeMetrics } from "./store";

export function metricsDatabaseUrl(): string | null {
  return process.env.METRICS_DATABASE_URL || null;
}

export async function refreshMetrics(db: Db, connectionString: string, now = new Date()) {
  const facts = await loadFacts(db);
  const result = computeAll({ ...facts, now });
  await writeMetrics(connectionString, result, {
    computed_for_day: result.today,
    refreshed_at: now.toISOString(),
    pilot_started: String(cfg.pilotStarted),
    players_total: String(result.playersTotal),
  });
  return { players: result.playersTotal, day: result.today };
}
