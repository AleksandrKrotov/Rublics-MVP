// Лимиты отправки кодов на настоящей PostgreSQL: предел, откат при отказе, параллельные запросы.
// Нужна база с миграциями (docker compose -f compose.dev.yml up -d && pnpm db:deploy); нет — пропуск.

import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@/lib/db-client";
import { reserveOtpSendQuota } from "@/lib/otp-send-limit";

process.env.DATABASE_URL ??= "postgresql://rublics:rublics@localhost:5432/rublics";
const db = createPrismaClient();
const available = await db.$queryRaw`SELECT 1 FROM "otp_send_counters" LIMIT 1`.then(
  () => true,
  () => false,
);
if (!available) console.warn("otp-limits-db: нет базы с миграциями на DATABASE_URL — тесты пропущены");

const tag = randomUUID().slice(0, 8);
const limits = {
  perEmail: [{ windowSeconds: 3600, max: 3 }],
  perIp: [{ windowSeconds: 3600, max: 5 }],
};
const now = new Date();

afterAll(async () => {
  if (available) await db.otpSendCounter.deleteMany({ where: { key: { contains: tag } } });
  await db.$disconnect();
});

describe.skipIf(!available)("лимиты отправки кодов (БД)", () => {
  it("по почте: после предела — отказ", async () => {
    const email = `a-${tag}@rublics.test`;
    const ip = `ip-a-${tag}`;
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await reserveOtpSendQuota(db, email, ip, now, limits));
    expect(results).toEqual([true, true, true, false]);
  });

  it("по IP: разные почты с одного адреса упираются в лимит IP; отказ не расходует лимит почты", async () => {
    const ip = `ip-b-${tag}`;
    const results = [];
    for (let i = 0; i < 6; i++) results.push(await reserveOtpSendQuota(db, `b${i}-${tag}@rublics.test`, ip, now, limits));
    expect(results).toEqual([true, true, true, true, true, false]);
    // Шестая почта получила отказ — её счётчик откатился, с другого IP она проходит 3 раза
    const other = [];
    for (let i = 0; i < 3; i++) other.push(await reserveOtpSendQuota(db, `b5-${tag}@rublics.test`, `ip-c-${tag}`, now, limits));
    expect(other).toEqual([true, true, true]);
  });

  it("параллельные запросы не превышают предел", async () => {
    const email = `d-${tag}@rublics.test`;
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => reserveOtpSendQuota(db, email, `ip-d${i}-${tag}`, now, limits)),
    );
    expect(results.filter(Boolean)).toHaveLength(3);
  });
});
