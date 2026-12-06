-- Метрики продукта: активные дни игрока и анонимные счётчики по дням (docs/metrics.md)
CREATE TABLE "player_active_days" (
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    CONSTRAINT "player_active_days_pkey" PRIMARY KEY ("userId","day")
);
CREATE INDEX "player_active_days_day_idx" ON "player_active_days"("day");
ALTER TABLE "player_active_days" ADD CONSTRAINT "player_active_days_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "anonymous_daily_counters" (
    "day" DATE NOT NULL,
    "event" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "anonymous_daily_counters_pkey" PRIMARY KEY ("day","event")
);

-- Бэкфилл (один раз, вместе с миграцией): активные дни из уже накопленных данных.
-- Время в БД — UTC без зоны; день — по Москве.
INSERT INTO "player_active_days" ("userId", "day")
SELECT DISTINCT "userId", d FROM (
    SELECT "userId", (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Moscow')::date AS d FROM "sessions"
    UNION ALL SELECT "userId", (("updatedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Moscow')::date FROM "sessions"
    UNION ALL SELECT id, (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Moscow')::date FROM "users"
    UNION ALL SELECT p."userId", ((t."executedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Moscow')::date
        FROM "trades" t JOIN "portfolios" p ON p.id = t."portfolioId" WHERE t.note IS NULL
    UNION ALL SELECT p."userId", ((o."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Moscow')::date
        FROM "orders" o JOIN "portfolios" p ON p.id = o."portfolioId"
    UNION ALL SELECT "userId", (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Moscow')::date FROM "test_attempts"
    UNION ALL SELECT "userId", (("readAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Moscow')::date FROM "lesson_progress" WHERE "readAt" IS NOT NULL
    UNION ALL SELECT "userId", (("passedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Moscow')::date FROM "lesson_progress" WHERE "passedAt" IS NOT NULL
    UNION ALL SELECT "userId", "day" FROM "activity_days"
) src
WHERE "userId" IN (SELECT id FROM "users")
ON CONFLICT DO NOTHING;
