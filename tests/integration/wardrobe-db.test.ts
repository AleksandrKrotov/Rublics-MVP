// Гардероб и жильё на настоящей PostgreSQL: покупка списывает монеты один раз (и при параллельных запросах),
// возврат в течение wardrobe.refundMinutes и отказ после, нехватка монет и копилка-цель, надеть/снять,
// переезд по уровню (окно один раз, интерьер без места — в инвентарь). Нужна база с миграциями (compose.dev.yml).

import { randomInt, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { housing, levels, profile as cfg, wardrobe } from "@/config/economy";
import { createPrismaClient } from "@/lib/db-client";
import { grantRewards } from "@/lib/learning/rewards";
import { acknowledgeMove, syncHousing } from "@/lib/wardrobe/housing";
import { buyItem, equipItem, getWardrobeState, refundItem, setGoal, unequipItem } from "@/lib/wardrobe/service";
import { resolveOutfit } from "@/lib/wardrobe/rules";

process.env.DATABASE_URL ??= "postgresql://rublics:rublics@localhost:5432/rublics";
const db = createPrismaClient();
const available = await db.$queryRaw`SELECT "housingStage" FROM "profiles" LIMIT 1`.then(
  () => true,
  () => false,
);
if (!available) console.warn("wardrobe-db: нет базы с миграциями на DATABASE_URL — тесты пропущены");

const MIN = 60_000;
const created: string[] = [];

async function newPlayer(coins: number, housingStage: number | null = 1) {
  const publicId = randomInt(10_000_000, 99_999_999);
  const user = await db.user.create({ data: { publicId, email: `wr-${randomUUID()}@rublics.test` } });
  created.push(user.id);
  const nick = `${cfg.nickname.tempPrefix}${String(publicId).slice(-4)}`;
  await db.profile.create({ data: { userId: user.id, nickname: nick, nicknameLower: nick.toLowerCase(), housingStage } });
  await db.wallet.create({ data: { userId: user.id } });
  await db.portfolio.create({ data: { userId: user.id, cash: 100_000 } });
  if (coins > 0) {
    await db.$transaction((tx) => grantRewards(tx, user.id, [{ currency: "COIN", amount: coins, source: "ADJUSTMENT", key: "test_coins" }]));
  }
  return user.id;
}

const coinsOf = async (userId: string) => (await db.wallet.findUniqueOrThrow({ where: { userId } })).coins;
const ledgerSum = async (userId: string) =>
  Number((await db.ledgerEntry.aggregate({ where: { userId, currency: "COIN" }, _sum: { amount: true } }))._sum.amount ?? 0);
const setLevel = (userId: string, level: number) => db.wallet.update({ where: { userId }, data: { level, xp: levels.thresholds[level - 1] } });

describe.skipIf(!available)("гардероб и жильё на БД", () => {
  afterAll(async () => {
    await db.user.deleteMany({ where: { id: { in: created } } });
    await db.$disconnect();
  });

  it("покупка: монеты списываются один раз, даже при параллельных нажатиях; предмет надет", async () => {
    const userId = await newPlayer(200);
    const price = wardrobe.prices.cap_red;
    const results = await Promise.all([buyItem(db, userId, "cap_red"), buyItem(db, userId, "cap_red"), buyItem(db, userId, "cap_red")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok).map((r) => !r.ok && r.code)).toEqual(["ALREADY_OWNED", "ALREADY_OWNED"]);
    expect(await coinsOf(userId)).toBe(200 - price);
    expect(await ledgerSum(userId)).toBe(200 - price);
    expect(await db.ledgerEntry.count({ where: { userId, source: "PURCHASE" } })).toBe(1);
    const state = await getWardrobeState(db, userId);
    expect(resolveOutfit(state.owned, state.housing.stage).head?.code).toBe("cap_red");
    // Стартовые не покупаются, чужих кодов нет
    expect(await buyItem(db, userId, "hoodie_base")).toMatchObject({ ok: false, code: "STARTER" });
    expect(await buyItem(db, userId, "nope")).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it(`возврат в течение ${wardrobe.refundMinutes} минут — монеты вернулись, предмет снят; после — отказ`, async () => {
    const userId = await newPlayer(300);
    const t0 = new Date();
    expect((await buyItem(db, userId, "jeans_blue", t0)).ok).toBe(true);
    expect((await buyItem(db, userId, "glasses_round", t0)).ok).toBe(true);

    const inTime = new Date(t0.getTime() + (wardrobe.refundMinutes - 1) * MIN);
    const both = await Promise.all([refundItem(db, userId, "jeans_blue", inTime), refundItem(db, userId, "jeans_blue", inTime)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(await coinsOf(userId)).toBe(300 - wardrobe.prices.glasses_round);
    expect(await ledgerSum(userId)).toBe(300 - wardrobe.prices.glasses_round);
    const state = await getWardrobeState(db, userId);
    expect(state.owned.map((o) => o.itemCode)).toEqual(["glasses_round"]);
    expect(resolveOutfit(state.owned, 1).bottom?.code).toBe("jeans_dark");

    const late = new Date(t0.getTime() + wardrobe.refundMinutes * MIN);
    expect(await refundItem(db, userId, "glasses_round", late)).toMatchObject({ ok: false, code: "REFUND_EXPIRED" });
    expect(await coinsOf(userId)).toBe(300 - wardrobe.prices.glasses_round);

    // После возврата предмет можно купить снова — новый ключ журнала
    expect((await buyItem(db, userId, "jeans_blue")).ok).toBe(true);
    expect(await db.ledgerEntry.count({ where: { userId, source: "PURCHASE" } })).toBe(3);
  });

  it("не хватает монет — ничего не списано; копилка-цель одна и снимается после покупки", async () => {
    const userId = await newPlayer(120);
    const res = await buyItem(db, userId, "sofa_loft");
    expect(res).toMatchObject({ ok: false, code: "NOT_ENOUGH", need: wardrobe.prices.sofa_loft - 120 });
    expect(await coinsOf(userId)).toBe(120);
    expect(await db.userItem.count({ where: { userId } })).toBe(0);

    expect((await setGoal(db, userId, "hoodie_violet")).ok).toBe(true);
    expect((await setGoal(db, userId, "sofa_loft")).ok).toBe(true);
    expect(await db.savingsGoal.findMany({ where: { userId }, select: { itemCode: true } })).toEqual([{ itemCode: "sofa_loft" }]);
    expect(await setGoal(db, userId, "hoodie_base")).toMatchObject({ ok: false });

    await db.$transaction((tx) => grantRewards(tx, userId, [{ currency: "COIN", amount: 200, source: "ADJUSTMENT", key: "test_more" }]));
    expect((await buyItem(db, userId, "sofa_loft")).ok).toBe(true);
    expect(await db.savingsGoal.count({ where: { userId } })).toBe(0);
    // В комнате для дивана места нет: куплен, лежит в инвентаре, поставить нельзя
    expect((await db.userItem.findFirstOrThrow({ where: { userId, itemCode: "sofa_loft" } })).equipped).toBe(false);
    expect(await equipItem(db, userId, "sofa_loft")).toMatchObject({ ok: false, code: "NO_ROOM" });
  });

  it("надеть и снять: платное заменяет стартовое, снятое возвращает стартовое; чужое не надеть", async () => {
    const userId = await newPlayer(400);
    expect(await equipItem(db, userId, "hoodie_violet")).toMatchObject({ ok: false, code: "NOT_OWNED" });
    await buyItem(db, userId, "hoodie_violet");
    await buyItem(db, userId, "sneakers_yellow");
    const outfit = async () => {
      const s = await getWardrobeState(db, userId);
      return resolveOutfit(s.owned, s.housing.stage);
    };
    expect((await outfit()).top?.code).toBe("hoodie_violet");

    expect((await unequipItem(db, userId, "hoodie_violet")).ok).toBe(true);
    expect((await outfit()).top?.code).toBe("hoodie_base");
    expect((await equipItem(db, userId, "hoodie_violet")).ok).toBe(true);
    expect((await outfit()).top?.code).toBe("hoodie_violet");
    // Стартовая вещь снимает платную того же слота
    expect((await equipItem(db, userId, "sneakers_white")).ok).toBe(true);
    expect((await outfit()).shoes?.code).toBe("sneakers_white");
    expect(await unequipItem(db, userId, "sneakers_white")).toMatchObject({ ok: false, code: "STARTER" });
  });

  it("переезд по уровню: окно один раз; интерьер без места — в инвентарь; существующий игрок — без окна", async () => {
    const userId = await newPlayer(200);
    const stage4 = housing.stages.find((s) => s.stage === 4)!;
    const stage5 = housing.stages.find((s) => s.stage === 5)!;
    await setLevel(userId, stage4.minLevel);
    const first = await syncHousing(db, userId);
    expect(first).toMatchObject({ stage: 4, movedFrom: 1, displaced: [] });
    await acknowledgeMove(db, userId);
    expect((await syncHousing(db, userId)).movedFrom).toBeNull();

    await buyItem(db, userId, "poster_rocket");
    await buyItem(db, userId, "plant_ficus");
    await setLevel(userId, stage5.minLevel);
    const moves = await Promise.all([syncHousing(db, userId), syncHousing(db, userId)]);
    for (const m of moves) expect(m).toMatchObject({ stage: 5, movedFrom: 4, displaced: ["poster_rocket"] });
    const rows = await db.userItem.findMany({ where: { userId }, select: { itemCode: true, equipped: true }, orderBy: { itemCode: "asc" } });
    expect(rows).toEqual([
      { itemCode: "plant_ficus", equipped: true },
      { itemCode: "poster_rocket", equipped: false },
    ]);
    await acknowledgeMove(db, userId);
    expect((await syncHousing(db, userId)).movedFrom).toBeNull();

    // Игрок, который был до жилья (housingStage NULL): жильё по уровню, окна нет
    const old = await newPlayer(0, null);
    await setLevel(old, 7);
    expect(await syncHousing(db, old)).toMatchObject({ stage: 4, movedFrom: null });
    expect((await db.profile.findUniqueOrThrow({ where: { userId: old } })).housingStage).toBe(4);
  });
});
