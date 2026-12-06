/**
 * База metrics (docs/metrics.md): создаёт базу, пользователей metrics_writer / metrics_reader, таблицы и права.
 * Идемпотентно; запускается сервисом migrate после миграций и seed: pnpm metrics:setup
 * Нужны DATABASE_URL (владелец основной базы), METRICS_WRITER_PASSWORD, METRICS_READER_PASSWORD;
 * без паролей — пропускает (локальная разработка без метрик).
 */
import { setupMetricsDatabase } from "@/lib/metrics/setup";

const adminUrl = process.env.DATABASE_URL;
const writer = process.env.METRICS_WRITER_PASSWORD;
const reader = process.env.METRICS_READER_PASSWORD;
const dbName = process.env.METRICS_DB_NAME || "rublics_metrics";

if (!adminUrl) {
  console.error("metrics-setup: нет DATABASE_URL");
  process.exit(1);
}
if (!writer || !reader) {
  console.log("metrics-setup: METRICS_WRITER_PASSWORD / METRICS_READER_PASSWORD не заданы — база метрик не настраивается");
  process.exit(0);
}

setupMetricsDatabase({
  adminUrl,
  dbName,
  writer: { role: "metrics_writer", password: writer },
  reader: { role: "metrics_reader", password: reader },
})
  .then(({ mainDb }) => console.log(`metrics-setup: база ${dbName} готова; основная база ${mainDb} закрыта для пользователей метрик`))
  .catch((e) => {
    console.error("metrics-setup: ошибка:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
