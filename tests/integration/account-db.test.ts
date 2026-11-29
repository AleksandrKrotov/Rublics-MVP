// Персонаж, ник и удаление аккаунта на настоящей PostgreSQL: монеты за персонажа один раз,
// ник уникален без учёта регистра, смена раз в N дней, worker удаляет данные после срока, отмена удаления.
// Нужна база с миграциями (compose.dev.yml), иначе тесты пропускаются.

import { randomInt, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { coins, profile as cfg } from "@/config/economy";
import { cancelAccountDeletion, purgeExpiredAccounts, requestAccountDeletion } from "@/lib/account/deletion";
import { deletionDueAt } from "@/lib/account/deletion-rules";
import { grantCharacterCoins } from "@/lib/coins";
import { createPrismaClient } from "@/lib/db-client";
import { changeNickname, suggestNicknames } from "@/lib/nickname/service";

process.env.DATABASE_URL ??= "postgresql://rublics:rublics@localhost:5432/rublics";
const db = createPrismaClient();
const available = await db.$queryRaw`SELECT "nicknameKey" FROM "profiles" LIMIT 1`.then(
  () => true,
  () => false,
);
if (!available) console.warn("account-db: нет базы с миграциями на DATABASE_URL — тесты пропущены");

const DAY = 24 * 60 * 60 * 1000;
const created: string[] = [];
const uniq = () => randomUUID().replace(/\D/g, "").slice(0, 6).padEnd(6, "7");

async function newPlayer() {
  const publicId = randomInt(10_000_000, 99_999_999);
  const email = `acc-${randomUUID()}@rublics.test`;
  const user = await db.user.create({ data: { publicId, email } });
  created.push(user.id);
  const nick = `${cfg.nickname.tempPrefix}${String(publicId).slice(-4)}`;
  await db.profile.create({ data: { userId: user.id, nickname: nick, nicknameLower: nick.toLowerCase() } });
  await db.wallet.create({ data: { userId: user.id } });
  const portfolio = await db.portfolio.create({ data: { userId: user.id, cash: 100_000 } });
  return { userId: user.id, email, portfolioId: portfolio.id };
}

describe.skipIf(!available)("персонаж, ник и удаление на БД", () => {
  afterAll(async () => {
    await db.user.deleteMany({ where: { id: { in: created } } });
    await db.$disconnect();
  });

  it("монеты за персонажа — один раз, и при параллельных вызовах", async () => {
    const { userId } = await newPlayer();
    const results = await Promise.all([grantCharacterCoins(db, userId), grantCharacterCoins(db, userId)]);
    expect(results.map((r) => r.coins).sort()).toEqual([0, coins.characterCreated]);
    expect((await grantCharacterCoins(db, userId)).coins).toBe(0);
    expect((await db.wallet.findUniqueOrThrow({ where: { userId } })).coins).toBe(coins.characterCreated);
    expect(await db.ledgerEntry.count({ where: { userId, currency: "COIN", idempotencyKey: "character_created" } })).toBe(1);
  });

  it("ник уникален без учёта регистра; временные ники могут совпадать", async () => {
    const a = await newPlayer();
    const b = await newPlayer();
    const nick = `Лис_${uniq()}`;
    expect(await changeNickname(db, a.userId, nick)).toEqual({ ok: true, nickname: nick });
    const taken = await changeNickname(db, b.userId, nick.toUpperCase());
    expect(taken.ok).toBe(false);
    // Параллельно один и тот же новый ник: занимает только один
    const c = await newPlayer();
    const d = await newPlayer();
    const race = `Ёж_${uniq()}`;
    const both = await Promise.all([changeNickname(db, c.userId, race), changeNickname(db, d.userId, race.toLowerCase())]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    // Подбор вариантов не предлагает занятые
    expect((await suggestNicknames(db)).map((s) => s.toLowerCase())).not.toContain(nick.toLowerCase());
    // Временные ники с одинаковыми цифрами — без ключа, не мешают друг другу
    const temp = await db.profile.updateMany({
      where: { userId: { in: [b.userId, c.userId] }, nicknameStatus: "TEMP" },
      data: { nickname: "Игрок_0000", nicknameLower: "игрок_0000" },
    });
    expect(temp.count).toBeGreaterThanOrEqual(1);
  });

  it(`смена ника — не чаще раза в ${cfg.nickname.changeCooldownDays} дней`, async () => {
    const { userId } = await newPlayer();
    const t0 = new Date("2026-11-01T12:00:00Z");
    expect((await changeNickname(db, userId, `Бобёр_${uniq()}`, t0)).ok).toBe(true);
    const early = await changeNickname(db, userId, `Кот_${uniq()}`, new Date(t0.getTime() + (cfg.nickname.changeCooldownDays - 1) * DAY));
    expect(early).toEqual({ ok: false, error: "Ник можно сменить 1 декабря." });
    const later = `Кот_${uniq()}`;
    expect(await changeNickname(db, userId, later, new Date(t0.getTime() + cfg.nickname.changeCooldownDays * DAY))).toEqual({
      ok: true,
      nickname: later,
    });
  });

  it("удаление: до срока данные на месте, отмена работает, после срока worker удаляет всё", async () => {
    const keep = await newPlayer();
    const gone = await newPlayer();
    const t0 = new Date("2026-10-01T10:00:00Z");
    await grantCharacterCoins(db, gone.userId);
    await db.profile.update({ where: { userId: gone.userId }, data: { baseLook: { skin: "beige", hair: "brown", top: "gray" } } });
    await db.session.create({ data: { userId: gone.userId, token: randomUUID(), expiresAt: new Date(Date.now() + DAY) } });
    await db.otpCooldown.create({ data: { key: `sign-in:${gone.email}`, lastSentAt: t0 } });
    await db.otpSendCounter.create({ data: { key: `email:${gone.email}:3600`, windowStart: t0, count: 1, expiresAt: new Date(Date.now() + DAY) } });
    await db.verification.create({ data: { identifier: `sign-in-otp-${gone.email}`, value: "x", expiresAt: new Date(Date.now() + DAY) } });

    await requestAccountDeletion(db, gone.userId, t0);
    await requestAccountDeletion(db, gone.userId, new Date(t0.getTime() + DAY)); // повтор дату не сдвигает
    await requestAccountDeletion(db, keep.userId, t0);
    await cancelAccountDeletion(db, keep.userId);

    const due = deletionDueAt(t0);
    expect(await purgeExpiredAccounts(db, new Date(due.getTime() - 1000))).toBe(0);
    expect(await db.user.count({ where: { id: gone.userId } })).toBe(1);

    expect(await purgeExpiredAccounts(db, due)).toBeGreaterThanOrEqual(1);
    for (const count of [
      db.user.count({ where: { id: gone.userId } }),
      db.profile.count({ where: { userId: gone.userId } }),
      db.wallet.count({ where: { userId: gone.userId } }),
      db.ledgerEntry.count({ where: { userId: gone.userId } }),
      db.portfolio.count({ where: { userId: gone.userId } }),
      db.session.count({ where: { userId: gone.userId } }),
      db.otpCooldown.count({ where: { key: { endsWith: gone.email } } }),
      db.otpSendCounter.count({ where: { key: { contains: gone.email } } }),
      db.verification.count({ where: { identifier: { endsWith: gone.email } } }),
    ]) {
      expect(await count).toBe(0);
    }
    // Отменивший удаление остаётся
    expect(await db.user.count({ where: { id: keep.userId } })).toBe(1);
  });
});
