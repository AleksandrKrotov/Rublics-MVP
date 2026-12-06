// Очистка данных входа на настоящей PostgreSQL (auth.retention): удаляется только устаревшее —
// сессии, истёкшие больше срока назад, старые коды и паузы, прошедшие окна счётчиков; активное не трогается.
// Нужна база с миграциями (compose.dev.yml), иначе тесты пропускаются.

import { randomInt, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { auth } from "@/config/economy";
import { cleanupAuthData } from "@/lib/auth-cleanup";
import { createPrismaClient } from "@/lib/db-client";

process.env.DATABASE_URL ??= "postgresql://rublics:rublics@localhost:5432/rublics";
const db = createPrismaClient();
const available = await db.$queryRaw`SELECT 1 FROM "otp_cooldowns" LIMIT 1`.then(
  () => true,
  () => false,
);
if (!available) console.warn("auth-cleanup-db: нет базы с миграциями на DATABASE_URL — тесты пропущены");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const tag = randomUUID().slice(0, 8);
const now = new Date();
const ago = (ms: number) => new Date(now.getTime() - ms);
const later = (ms: number) => new Date(now.getTime() + ms);
const created: string[] = [];

afterAll(async () => {
  if (available) {
    await db.user.deleteMany({ where: { id: { in: created } } });
    await db.verification.deleteMany({ where: { identifier: { contains: tag } } });
    await db.otpCooldown.deleteMany({ where: { key: { contains: tag } } });
    await db.otpSendCounter.deleteMany({ where: { key: { contains: tag } } });
  }
  await db.$disconnect();
});

describe.skipIf(!available)("очистка данных входа (БД)", () => {
  it("сессии: удаляет истёкшие больше срока назад, не трогает активные и недавно истёкшие", async () => {
    const user = await db.user.create({ data: { publicId: randomInt(10_000_000, 99_999_999), email: `cl-${tag}@rublics.test` } });
    created.push(user.id);
    const keep = auth.retention.sessionKeepDays * DAY;
    const session = (name: string, expiresAt: Date, createdAt = ago(30 * DAY)) =>
      db.session.create({
        data: { token: `${name}-${tag}`, userId: user.id, expiresAt, createdAt, ipAddress: "10.0.0.1", userAgent: "UA" },
      });
    const old = await session("old", ago(keep + HOUR));
    const recent = await session("recent", ago(keep - HOUR));
    // Активная сессия, созданная давно (продлевалась): остаётся
    const active = await session("active", later(5 * DAY));
    const fresh = await session("fresh", later(7 * DAY), now);

    const res = await cleanupAuthData(db, now);
    expect(res.sessions).toBeGreaterThanOrEqual(1);
    const left = await db.session.findMany({ where: { userId: user.id }, select: { id: true } });
    expect(left.map((s) => s.id).sort()).toEqual([recent.id, active.id, fresh.id].sort());
    expect(left.some((s) => s.id === old.id)).toBe(false);
  });

  it("коды входа и паузы: удаляет старше срока, свежие остаются", async () => {
    const keep = auth.retention.otpKeepDays * DAY;
    const code = (name: string, createdAt: Date) =>
      db.verification.create({
        data: {
          identifier: `sign-in-otp-${name}-${tag}@rublics.test`,
          value: "hash",
          createdAt,
          expiresAt: new Date(createdAt.getTime() + auth.otpTtlSeconds * 1000),
        },
      });
    const oldCode = await code("old", ago(keep + HOUR));
    const liveCode = await code("live", ago(60_000));
    await db.otpCooldown.createMany({
      data: [
        { key: `sign-in:old-${tag}@rublics.test`, lastSentAt: ago(keep + HOUR) },
        { key: `sign-in:live-${tag}@rublics.test`, lastSentAt: ago(30_000) },
      ],
    });

    await cleanupAuthData(db, now);
    const codes = await db.verification.findMany({ where: { identifier: { contains: tag } }, select: { id: true } });
    expect(codes.map((c) => c.id)).toEqual([liveCode.id]);
    expect(codes.some((c) => c.id === oldCode.id)).toBe(false);
    const cooldowns = await db.otpCooldown.findMany({ where: { key: { contains: tag } }, select: { key: true } });
    expect(cooldowns.map((c) => c.key)).toEqual([`sign-in:live-${tag}@rublics.test`]);
  });

  it("счётчики отправки: удаляет прошедшие окна, текущие остаются", async () => {
    await db.otpSendCounter.createMany({
      data: [
        { key: `email:past-${tag}:3600`, windowStart: ago(2 * HOUR), expiresAt: ago(HOUR), count: 3 },
        { key: `ip:current-${tag}:86400`, windowStart: ago(HOUR), expiresAt: later(23 * HOUR), count: 7 },
      ],
    });
    await cleanupAuthData(db, now);
    const left = await db.otpSendCounter.findMany({ where: { key: { contains: tag } }, select: { key: true, count: true } });
    expect(left).toEqual([{ key: `ip:current-${tag}:86400`, count: 7 }]);
  });

  it("повторный запуск ничего не ломает", async () => {
    await expect(cleanupAuthData(db, now)).resolves.toBeDefined();
  });
});
