/**
 * Ручной пересчёт метрик (docs/metrics.md): pnpm metrics:refresh
 * На сервере — см. deploy/DEPLOY.md («Метрики»). Идемпотентно: повторный запуск даёт то же самое.
 * Нужны DATABASE_URL (основная база, только чтение) и METRICS_DATABASE_URL (metrics_writer).
 */
import { createPrismaClient } from "@/lib/db-client";
import { metricsDatabaseUrl, refreshMetrics } from "@/lib/metrics/refresh";

const url = metricsDatabaseUrl();
if (!url) {
  console.error("Задайте METRICS_DATABASE_URL (пользователь metrics_writer, база rublics_metrics)");
  process.exit(1);
}
const db = createPrismaClient();
refreshMetrics(db, url)
  .then(({ players, day }) => console.log(`✔ Метрики пересчитаны на ${day}: игроков ${players}`))
  .catch((e) => {
    console.error("✖ Пересчёт не удался:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
