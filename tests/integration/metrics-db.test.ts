// Метрики продукта на настоящей PostgreSQL (docs/metrics.md): идемпотентность пересчёта, отсутствие персональных
// данных в базе metrics, права metrics_reader. Нужна база с миграциями (compose.dev.yml), иначе тесты пропускаются.
// Создаёт отдельную базу rublics_metrics_test и пользователей *_test — рабочие metrics_writer/metrics_reader не трогает.

import { randomInt, randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@/lib/db-client";
import { dayKeyToDbDate, mskDayKey } from "@/lib/market/time";
import { bumpCounter } from "@/lib/metrics/counters";
import { refreshMetrics } from "@/lib/metrics/refresh";
import { metricsUrl, setupMetricsDatabase } from "@/lib/metrics/setup";
import { METRICS_TABLES } from "@/lib/metrics/store";

process.env.DATABASE_URL ??= "postgresql://rublics:rublics@localhost:5432/rublics";
const adminUrl = process.env.DATABASE_URL;
const db = createPrismaClient();
const available = await db.$queryRaw`SELECT 1 FROM player_active_days LIMIT 1`.then(
  () => true,
  () => false,
);
if (!available) console.warn("metrics-db: нет базы с миграциями на DATABASE_URL — тесты пропущены");

const DB_NAME = "rublics_metrics_test";
const writer = { role: "metrics_writer_test", password: `w${randomUUID().replace(/-/g, "")}` };
const reader = { role: "metrics_reader_test", password: `r${randomUUID().replace(/-/g, "")}` };
const writerUrl = metricsUrl(adminUrl, DB_NAME, writer.role, writer.password);
const readerUrl = metricsUrl(adminUrl, DB_NAME, reader.role, reader.password);

let firstLessonSeeded = false;
const created: { id: string; email: string; nickname: string; publicId: number }[] = [];
const DAY = 24 * 60 * 60 * 1000;

async function newPlayer(daysAgo: number, level: "BEGINNER" | "ADVANCED" | null) {
  const publicId = randomInt(10_000_000, 99_999_999);
  const email = `metrics-${randomUUID()}@rublics.test`;
  const nickname = `MetricsNick${randomInt(100_000, 999_999)}`;
  const registeredAt = new Date(Date.now() - daysAgo * DAY);
  const user = await db.user.create({ data: { publicId, email, createdAt: registeredAt } });
  created.push({ id: user.id, email, nickname, publicId });
  await db.profile.create({
    data: {
      userId: user.id,
      nickname,
      nicknameLower: nickname.toLowerCase(),
      knowledgeLevel: level,
      onboardingDoneAt: registeredAt,
      baseLook: { skin: "s1", hair: "h1", top: "t1" },
    },
  });
  await db.wallet.create({ data: { userId: user.id } });
  const portfolio = await db.portfolio.create({ data: { userId: user.id, cash: 100_000 } });
  for (const offset of [0, 1]) {
    await db.playerActiveDay.create({ data: { userId: user.id, day: dayKeyToDbDate(mskDayKey(new Date(registeredAt.getTime() + offset * DAY))) } });
  }
  return { userId: user.id, portfolioId: portfolio.id, registeredAt };
}

async function dumpMetrics(): Promise<Record<string, unknown[]>> {
  const c = new Client({ connectionString: readerUrl });
  await c.connect();
  try {
    const out: Record<string, unknown[]> = {};
    for (const t of METRICS_TABLES) out[t] = (await c.query(`SELECT * FROM ${t} ORDER BY 1, 2`)).rows;
    return out;
  } finally {
    await c.end();
  }
}

describe.skipIf(!available)("метрики на БД", () => {
  beforeAll(async () => {
    await setupMetricsDatabase({ adminUrl, dbName: DB_NAME, writer, reader });
    const a = await newPlayer(10, "BEGINNER");
    const b = await newPlayer(3, "ADVANCED");
    // Тест первого урока первого блока: в seed у него block_order = step_order = 0 — как у строки «Все тесты» до исправления.
    // Повторные попытки (не первые) тоже есть — в баллы не попадают.
    const lesson = await db.lesson.findFirst({
      where: { order: 0, isActive: true, comingSoon: false, block: { order: 0, isActive: true } },
      select: { id: true, blockId: true },
    });
    if (lesson) {
      firstLessonSeeded = true;
      const finishedAt = new Date();
      for (const [userId, first, correct] of [[a.userId, true, 3], [a.userId, false, 5], [b.userId, true, 5], [b.userId, false, 4]] as const) {
        await db.testAttempt.create({ data: { userId, kind: "TEST", lessonId: lesson.id, correct, total: 5, isFirstAttempt: first, finishedAt } });
      }
      await db.testAttempt.create({ data: { userId: a.userId, kind: "EXAM", blockId: lesson.blockId, correct: 7, total: 10, isFirstAttempt: true, finishedAt } });
    }
    await newPlayer(1, null);
    const instrument = await db.instrument.findFirst({ select: { id: true } });
    if (instrument) {
      await db.order.create({
        data: { portfolioId: a.portfolioId, instrumentId: instrument.id, side: "BUY", type: "STOP_LOSS", lots: 1, triggerPrice: 1, createdAt: new Date(a.registeredAt.getTime() + 60_000) },
      });
    }
  });

  afterAll(async () => {
    await db.user.deleteMany({ where: { id: { in: created.map((c) => c.id) } } });
    await db.$disconnect();
  });

  it("пересчёт идемпотентен: повторный запуск даёт те же таблицы", async () => {
    const now = new Date();
    await refreshMetrics(db, writerUrl, now);
    const first = await dumpMetrics();
    await refreshMetrics(db, writerUrl, now);
    expect(await dumpMetrics()).toEqual(first);
    expect(first.activity_daily.length).toBeGreaterThan(0);
    expect(first.funnel_daily.length).toBeGreaterThan(0);
  });

  it("тест первого урока (0, 0) и строка «Все тесты» не конфликтуют по ключу test_scores", async ({ skip }) => {
    if (!firstLessonSeeded) skip();
    await refreshMetrics(db, writerUrl);
    const rows = (await dumpMetrics()).test_scores as { block_order: number; step_order: number; segment_type: string; segment: string; attempts: number }[];
    expect(rows.find((r) => r.block_order === 0 && r.step_order === 0 && r.segment_type === "all")?.attempts).toBeGreaterThanOrEqual(2);
    expect(rows.filter((r) => r.block_order === -1 && r.step_order === -1).length).toBeGreaterThan(0);
  });

  it("одновременные пересчёты не падают и дают тот же результат", async () => {
    const now = new Date();
    await Promise.all([refreshMetrics(db, writerUrl, now), refreshMetrics(db, writerUrl, now), refreshMetrics(db, writerUrl, now)]);
    const after = await dumpMetrics();
    await refreshMetrics(db, writerUrl, now);
    expect(await dumpMetrics()).toEqual(after);
  });

  it("в базе metrics нет почты, ников, id и публичных номеров игроков", async () => {
    const dump = JSON.stringify(await dumpMetrics());
    for (const p of created) {
      expect(dump).not.toContain(p.email);
      expect(dump).not.toContain(p.nickname);
      expect(dump).not.toContain(p.id);
      expect(dump).not.toContain(String(p.publicId));
    }
    const c = new Client({ connectionString: readerUrl });
    await c.connect();
    try {
      const cols = await c.query<{ column_name: string }>(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public'",
      );
      for (const { column_name } of cols.rows) expect(column_name).not.toMatch(/user|email|nick|public_id|ip|session/i);
    } finally {
      await c.end();
    }
  });

  it("metrics_reader только читает и не подключается к основной базе", async () => {
    const c = new Client({ connectionString: readerUrl });
    await c.connect();
    try {
      await expect(c.query("INSERT INTO meta (key, value) VALUES ('x', 'y')")).rejects.toThrow();
    } finally {
      await c.end();
    }
    const mainDbName = new URL(adminUrl).pathname.slice(1);
    const main = new Client({ connectionString: metricsUrl(adminUrl, mainDbName, reader.role, reader.password) });
    await expect(main.connect()).rejects.toThrow();
    await main.end().catch(() => {});
    const w = new Client({ connectionString: metricsUrl(adminUrl, mainDbName, writer.role, writer.password) });
    await expect(w.connect()).rejects.toThrow();
    await w.end().catch(() => {});
  });

  it("анонимный счётчик: только +1 к числу за день", async () => {
    const day = dayKeyToDbDate(mskDayKey(new Date()));
    const before = (await db.anonymousDailyCounter.findUnique({ where: { day_event: { day, event: "start_open" } } }))?.count ?? 0;
    await Promise.all([bumpCounter(db, "start_open"), bumpCounter(db, "start_open")]);
    const after = await db.anonymousDailyCounter.findUniqueOrThrow({ where: { day_event: { day, event: "start_open" } } });
    expect(after.count).toBe(before + 2);
    expect(Object.keys(after).sort()).toEqual(["count", "day", "event"]);
  });

  it("активные дни удаляются вместе с аккаунтом", async () => {
    const p = await newPlayer(0, null);
    await db.user.delete({ where: { id: p.userId } });
    expect(await db.playerActiveDay.count({ where: { userId: p.userId } })).toBe(0);
  });
});
