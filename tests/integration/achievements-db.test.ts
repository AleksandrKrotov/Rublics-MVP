// Достижения и монеты на настоящей PostgreSQL: выдача, «повторно не выдаётся», параллельные проверки,
// монеты через журнал, тосты, витрина, монеты за персонажа.
// Нужна база с миграциями: docker compose -f compose.dev.yml up -d && prisma migrate deploy (DATABASE_URL — localhost:5432).
// Нет базы — тесты пропускаются. Данные — свои, с уникальными id, удаляются после.

import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { achievements as achievementCfg, coins, levels } from "@/config/economy";
import { backfillAchievementXp, checkAchievements } from "@/lib/achievements/service";
import { setShowcase } from "@/lib/achievements/showcase";
import { grantCharacterCoins } from "@/lib/coins";
import { createPrismaClient } from "@/lib/db-client";
import { achievements as catalog } from "../../prisma/seed/achievements";

process.env.DATABASE_URL ??= "postgresql://rublics:rublics@localhost:5432/rublics";
const db = createPrismaClient();
const available = await db.$queryRaw`SELECT "enabled" FROM "achievements" LIMIT 1`.then(
  () => true,
  () => false,
);
if (!available) console.warn("achievements-db: нет базы с миграциями на DATABASE_URL — тесты пропущены");

const created = { users: [] as string[], instruments: [] as string[] };
const NOW = new Date("2026-11-28T12:00:00Z");

async function newPlayer() {
  const user = await db.user.create({ data: { publicId: randomInt(10_000_000, 99_999_999), email: `ach-${randomUUID()}@rublics.test` } });
  created.users.push(user.id);
  await db.wallet.create({ data: { userId: user.id } });
  const p = await db.portfolio.create({ data: { userId: user.id, cash: 100_000 } });
  return { userId: user.id, portfolioId: p.id };
}

async function newStock() {
  const secid = `TA${randomUUID().slice(0, 8).toUpperCase()}`;
  const inst = await db.instrument.create({ data: { secid, board: "TQBR", name: secid, shortName: secid, type: "STOCK", sector: "Финансы" } });
  created.instruments.push(inst.id);
  return inst;
}

async function buy(portfolioId: string, instrumentId: string, executedAt = NOW) {
  await db.trade.create({ data: { portfolioId, instrumentId, side: "BUY", quantity: 1, price: 100, amount: 100, commission: 0, executedAt } });
}

const coinsOf = async (userId: string) => (await db.wallet.findUniqueOrThrow({ where: { userId } })).coins;
const coinLedger = (userId: string) => db.ledgerEntry.findMany({ where: { userId, currency: "COIN" }, orderBy: { createdAt: "asc" } });

describe.skipIf(!available)("достижения на БД", () => {
  beforeAll(async () => {
    // Каталог как в seed (идемпотентно)
    for (const [order, a] of catalog.entries()) {
      const data = { ...a, target: a.target ?? null, enabled: a.enabled ?? true, hidden: a.hidden ?? false, order };
      await db.achievement.upsert({ where: { code: a.code }, create: data, update: data });
    }
  });

  afterAll(async () => {
    await db.trade.deleteMany({ where: { instrumentId: { in: created.instruments } } });
    await db.position.deleteMany({ where: { instrumentId: { in: created.instruments } } });
    await db.user.deleteMany({ where: { id: { in: created.users } } });
    await db.instrument.deleteMany({ where: { id: { in: created.instruments } } });
    await db.$disconnect();
  });

  it("первая покупка: достижение, монеты через журнал, тост; повторно не выдаётся", async () => {
    const { userId, portfolioId } = await newPlayer();
    const stock = await newStock();
    expect(await checkAchievements(db, userId, { now: NOW })).toEqual([]);

    await buy(portfolioId, stock.id);
    const got = await checkAchievements(db, userId, { now: NOW });
    expect(got.map((a) => a.code)).toEqual(["first_trade"]);
    expect(got[0].coins).toBe(coins.achievement.BRONZE);
    expect(await coinsOf(userId)).toBe(coins.achievement.BRONZE);

    const ledger = await coinLedger(userId);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ source: "ACHIEVEMENT", idempotencyKey: "achievement:first_trade" });
    expect(Number(ledger[0].balanceAfter)).toBe(coins.achievement.BRONZE);

    const notes = await db.notification.findMany({ where: { userId, type: "ACHIEVEMENT" } });
    expect(notes).toHaveLength(1);
    expect(notes[0].payload).toMatchObject({ code: "first_trade", title: "Первая сделка" });

    // Повтор и ещё одна покупка — ничего нового
    await buy(portfolioId, stock.id);
    expect(await checkAchievements(db, userId, { now: NOW })).toEqual([]);
    expect(await coinsOf(userId)).toBe(coins.achievement.BRONZE);
    expect(await db.notification.count({ where: { userId } })).toBe(1);
  });

  it("параллельные проверки выдают достижение один раз", async () => {
    const { userId, portfolioId } = await newPlayer();
    await buy(portfolioId, (await newStock()).id);
    const results = await Promise.all(Array.from({ length: 4 }, () => checkAchievements(db, userId, { now: NOW })));
    expect(results.flat().filter((a) => a.code === "first_trade")).toHaveLength(1);
    expect(await coinsOf(userId)).toBe(coins.achievement.BRONZE);
    expect(await db.ledgerEntry.count({ where: { userId, idempotencyKey: "achievement:first_trade" } })).toBe(1);
    expect(await db.ledgerEntry.count({ where: { userId, idempotencyKey: "achievement_xp:first_trade" } })).toBe(1);
    expect((await db.wallet.findUniqueOrThrow({ where: { userId } })).xp).toBe(achievementCfg.xp.BRONZE);
  });

  it("доначисление XP за полученные раньше достижения — один раз, уровень пересчитан", async () => {
    const { userId } = await newPlayer();
    // До XP за достижения: 3 250 XP (9-й уровень), «Академик» уже получен, но XP за него не начислялся
    await db.wallet.update({ where: { userId }, data: { xp: 3250, level: 9 } });
    const academic = await db.achievement.findUniqueOrThrow({ where: { code: "academic" } });
    await db.userAchievement.create({ data: { userId, achievementId: academic.id, progress: 2, unlockedAt: NOW } });

    expect(await backfillAchievementXp(db, { userIds: [userId] })).toBe(achievementCfg.xp.LEGEND);
    expect(await backfillAchievementXp(db, { userIds: [userId] })).toBe(0);
    const wallet = await db.wallet.findUniqueOrThrow({ where: { userId } });
    expect(wallet.xp).toBe(3250 + achievementCfg.xp.LEGEND);
    expect(wallet.level).toBe(levels.max);
    expect(await db.ledgerEntry.count({ where: { userId, idempotencyKey: "achievement_xp:academic" } })).toBe(1);
  });

  it("тесты: первый шаг, отличник и мем; монеты по редкости; без тостов при notify: false", async () => {
    const { userId } = await newPlayer();
    const lesson = await db.lesson.findFirst({ select: { id: true } });
    if (!lesson) return; // в базе нет уроков — сценарий проверяется на стеке с seed
    const attempt = (correct: number, first: boolean, at: Date) =>
      db.testAttempt.create({ data: { userId, kind: "TEST", lessonId: lesson.id, correct, total: 5, isFirstAttempt: first, finishedAt: at } });
    await attempt(0, true, new Date(NOW.getTime() - 3_600_000));
    await attempt(5, false, NOW);
    const got = (await checkAchievements(db, userId, { now: NOW, notify: false })).map((a) => a.code).sort();
    // 0/5 с первой попытки — мем; 5/5 на пересдаче — «первый шаг» и «работа над ошибками», но не «отличник»
    expect(got).toEqual(["first_step", "mistakes_fixed", "what_test"]);
    expect(await coinsOf(userId)).toBe(coins.achievement.BRONZE * 2 + coins.achievement.MEME);
    expect(await db.notification.count({ where: { userId } })).toBe(0);
  });

  it("прогресс неполученных сохраняется («3/7»), «Терпеливый» — по дате открытия позиции", async () => {
    const { userId, portfolioId } = await newPlayer();
    await db.streak.create({ data: { userId, current: 3, best: 3 } });
    const stock = await newStock();
    await db.position.create({ data: { portfolioId, instrumentId: stock.id, quantity: 1, avgPrice: 100, openedAt: new Date(NOW.getTime() - 31 * 86_400_000) } });
    const got = (await checkAchievements(db, userId, { now: NOW })).map((a) => a.code);
    expect(got).toContain("patient");
    const week = await db.userAchievement.findFirst({ where: { userId, achievement: { code: "week_in" } } });
    expect(week).toMatchObject({ progress: 3, unlockedAt: null });
  });

  it("витрина: только полученные, слот занят — прежнее уходит, переезд в другой слот", async () => {
    const { userId, portfolioId } = await newPlayer();
    const stock = await newStock();
    await buy(portfolioId, stock.id);
    await db.position.create({ data: { portfolioId, instrumentId: stock.id, quantity: 1, avgPrice: 100, openedAt: new Date(NOW.getTime() - 40 * 86_400_000) } });
    await checkAchievements(db, userId, { now: NOW });

    expect((await setShowcase(db, userId, "insurance", 1)).ok).toBe(false); // не получено
    expect((await setShowcase(db, userId, "time_machine", 1)).ok).toBe(false); // выключено
    expect((await setShowcase(db, userId, "first_trade", 4)).ok).toBe(false); // нет такого слота

    expect(await setShowcase(db, userId, "first_trade", 1)).toEqual({ ok: true, slot: 1 });
    expect(await setShowcase(db, userId, "patient", 1)).toEqual({ ok: true, slot: 1 });
    const slots = async () =>
      Object.fromEntries(
        (await db.userAchievement.findMany({ where: { userId, showcaseSlot: { not: null } }, include: { achievement: true } })).map((u) => [u.achievement.code, u.showcaseSlot]),
      );
    expect(await slots()).toEqual({ patient: 1 });
    await setShowcase(db, userId, "first_trade", 2);
    await setShowcase(db, userId, "patient", 3);
    expect(await slots()).toEqual({ first_trade: 2, patient: 3 });
    await setShowcase(db, userId, "patient", null);
    expect(await slots()).toEqual({ first_trade: 2 });
  });

  it("монеты за создание персонажа — один раз", async () => {
    const { userId } = await newPlayer();
    expect(await grantCharacterCoins(db, userId)).toEqual({ coins: coins.characterCreated });
    expect(await grantCharacterCoins(db, userId)).toEqual({ coins: 0 });
    expect(await coinsOf(userId)).toBe(coins.characterCreated);
    expect(await db.ledgerEntry.count({ where: { userId, idempotencyKey: "character_created", source: "START_BONUS" } })).toBe(1);
  });
});
