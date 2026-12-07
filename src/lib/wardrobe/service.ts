// Гардероб: покупка, возврат, надеть/снять, копилка-цель (макеты «13.4», «13.6», «13.7»).
// Монеты меняются только через журнал LedgerEntry (currency COIN) в одной транзакции с Wallet.coins,
// под блокировкой кошелька (SELECT … FOR UPDATE): параллельные покупки идут по одной, вторая видит,
// что предмет уже куплен, и ничего не списывает. Ключи: item_buy:<UserItem.id>, item_refund:<UserItem.id>.
import { randomUUID } from "node:crypto";
import type { WardrobeItemCode } from "@/config/economy";
import { fitsHousing } from "@/content/housing";
import { findItem, isInteriorSlot, isStarter, priceOf, wardrobeItems, type WardrobeItem } from "@/content/wardrobe";
import type { Db } from "@/lib/db-client";
import { insertLedger } from "@/lib/learning/rewards";
import { defaultLook, parseLook } from "@/content/character";
import { canRefund, refundDeadline, resolveOutfit, wornItems } from "@/lib/wardrobe/rules";
import { syncHousing } from "@/lib/wardrobe/housing";

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

export type WardrobeError = "NOT_FOUND" | "ALREADY_OWNED" | "NOT_ENOUGH" | "NOT_OWNED" | "REFUND_EXPIRED" | "NO_ROOM" | "STARTER";
export type WardrobeResult<T = object> = ({ ok: true } & T) | { ok: false; code: WardrobeError; error: string; need?: number };

const fail = (code: WardrobeError, error: string, extra: { need?: number } = {}) => ({ ok: false as const, code, error, ...extra });

async function lockCoins(tx: Tx, userId: string): Promise<number> {
  const [w] = await tx.$queryRaw<{ coins: number }[]>`SELECT coins FROM wallets WHERE "userId" = ${userId} FOR UPDATE`;
  if (!w) throw new Error(`Нет кошелька у игрока ${userId}`);
  return w.coins;
}

const sameSlotCodes = (item: WardrobeItem) => wardrobeItems.filter((i) => i.slot === item.slot).map((i) => i.code);

/** Купить предмет: монеты списываются один раз, предмет сразу в инвентаре и надет (интерьер — если есть место). */
export async function buyItem(db: Db, userId: string, code: string, now = new Date()): Promise<WardrobeResult<{ coins: number; equipped: boolean }>> {
  const item = findItem(code);
  if (!item) return fail("NOT_FOUND", "Такого предмета нет.");
  if (isStarter(item.code)) return fail("STARTER", "Этот предмет уже есть у тебя.");
  const price = priceOf(item.code);
  const stage = isInteriorSlot(item.slot) ? (await syncHousing(db, userId)).stage : 0;

  return db.$transaction(async (tx) => {
    const coins = await lockCoins(tx, userId);
    const owned = await tx.userItem.findUnique({ where: { userId_itemCode: { userId, itemCode: item.code } }, select: { id: true } });
    if (owned) return fail("ALREADY_OWNED", "Этот предмет уже в инвентаре.");
    if (coins < price) return fail("NOT_ENOUGH", `Не хватает ${price - coins} монет.`, { need: price - coins });

    const equip = !isInteriorSlot(item.slot) || fitsHousing(item.slot, stage);
    const id = randomUUID();
    if (equip) await tx.userItem.updateMany({ where: { userId, itemCode: { in: sameSlotCodes(item) } }, data: { equipped: false } });
    await tx.userItem.create({
      data: { id, userId, itemCode: item.code, source: "SHOP", equipped: equip, pricePaid: price, acquiredAt: now, refundableUntil: refundDeadline(now) },
    });
    const after = coins - price;
    const written = await insertLedger(tx, userId, null, { currency: "COIN", amount: -price, source: "PURCHASE", key: `item_buy:${id}`, refType: "item", refId: item.code }, after);
    if (!written) throw new Error("Повтор ключа покупки");
    await tx.wallet.update({ where: { userId }, data: { coins: after } });
    // Цель достигнута — копилка освобождается
    await tx.savingsGoal.deleteMany({ where: { userId, itemCode: item.code } });
    return { ok: true as const, coins: after, equipped: equip };
  });
}

/** Вернуть покупку в течение wardrobe.refundMinutes: монеты возвращаются, предмет снимается и уходит из инвентаря. */
export async function refundItem(db: Db, userId: string, code: string, now = new Date()): Promise<WardrobeResult<{ coins: number }>> {
  const item = findItem(code);
  if (!item) return fail("NOT_FOUND", "Такого предмета нет.");
  return db.$transaction(async (tx) => {
    const coins = await lockCoins(tx, userId);
    const row = await tx.userItem.findUnique({ where: { userId_itemCode: { userId, itemCode: item.code } } });
    if (!row) return fail("NOT_OWNED", "Этого предмета нет в инвентаре.");
    if (row.source !== "SHOP" || !canRefund(row, now)) return fail("REFUND_EXPIRED", "Вернуть можно только в первые минуты после покупки.");

    const after = coins + row.pricePaid;
    const written = await insertLedger(
      tx,
      userId,
      null,
      { currency: "COIN", amount: row.pricePaid, source: "REFUND", key: `item_refund:${row.id}`, refType: "item", refId: item.code },
      after,
    );
    if (!written) throw new Error("Повтор ключа возврата");
    await tx.userItem.delete({ where: { id: row.id } });
    await tx.wallet.update({ where: { userId }, data: { coins: after } });
    return { ok: true as const, coins: after };
  });
}

/** Надеть предмет (или поставить в жильё). Стартовый — снимает платный предмет того же слота. */
export async function equipItem(db: Db, userId: string, code: string): Promise<WardrobeResult> {
  const item = findItem(code);
  if (!item) return fail("NOT_FOUND", "Такого предмета нет.");
  if (isStarter(item.code)) {
    await db.userItem.updateMany({ where: { userId, itemCode: { in: sameSlotCodes(item) } }, data: { equipped: false } });
    return { ok: true };
  }
  if (isInteriorSlot(item.slot)) {
    const { stage } = await syncHousing(db, userId);
    if (!fitsHousing(item.slot, stage)) return fail("NO_ROOM", "В твоём жилье для этой вещи пока нет места.");
  }
  return db.$transaction(async (tx) => {
    const row = await tx.userItem.findUnique({ where: { userId_itemCode: { userId, itemCode: item.code } }, select: { id: true } });
    if (!row) return fail("NOT_OWNED", "Сначала купи этот предмет.");
    await tx.userItem.updateMany({ where: { userId, itemCode: { in: sameSlotCodes(item) }, NOT: { id: row.id } }, data: { equipped: false } });
    await tx.userItem.update({ where: { id: row.id }, data: { equipped: true } });
    return { ok: true as const };
  });
}

/** Снять предмет: одежда — вернётся стартовая (у головы и аксессуара — пусто), интерьер — убрать из жилья. */
export async function unequipItem(db: Db, userId: string, code: string): Promise<WardrobeResult> {
  const item = findItem(code);
  if (!item) return fail("NOT_FOUND", "Такого предмета нет.");
  if (isStarter(item.code)) return fail("STARTER", "Стартовую вещь снять нельзя — надень другую.");
  const { count } = await db.userItem.updateMany({ where: { userId, itemCode: item.code }, data: { equipped: false } });
  return count > 0 ? { ok: true } : fail("NOT_OWNED", "Этого предмета нет в инвентаре.");
}

/** Закрепить копилку-цель (одна на игрока: новая заменяет старую). */
export async function setGoal(db: Db, userId: string, code: string): Promise<WardrobeResult> {
  const item = findItem(code);
  if (!item || isStarter(item.code)) return fail("NOT_FOUND", "Такого предмета нет в магазине.");
  const owned = await db.userItem.findUnique({ where: { userId_itemCode: { userId, itemCode: item.code } }, select: { id: true } });
  if (owned) return fail("ALREADY_OWNED", "Этот предмет уже в инвентаре.");
  await db.savingsGoal.upsert({ where: { userId }, create: { userId, itemCode: item.code }, update: { itemCode: item.code, createdAt: new Date() } });
  return { ok: true };
}

export async function clearGoal(db: Db, userId: string): Promise<WardrobeResult> {
  await db.savingsGoal.deleteMany({ where: { userId } });
  return { ok: true };
}

/** Всё для экрана гардероба и рисунка персонажа. */
export async function getWardrobeState(db: Db, userId: string) {
  const housing = await syncHousing(db, userId);
  const [wallet, owned, goal] = await Promise.all([
    db.wallet.findUnique({ where: { userId }, select: { coins: true } }),
    db.userItem.findMany({
      where: { userId },
      select: { itemCode: true, equipped: true, acquiredAt: true, refundableUntil: true, pricePaid: true },
      orderBy: { acquiredAt: "asc" },
    }),
    db.savingsGoal.findUnique({ where: { userId }, select: { itemCode: true } }),
  ]);
  const goalItem = goal ? findItem(goal.itemCode) : undefined;
  return {
    coins: wallet?.coins ?? 0,
    owned: owned.filter((o) => findItem(o.itemCode)),
    goal: goalItem ? (goalItem.code as WardrobeItemCode) : null,
    housing,
  };
}

/** Надетое — для аватара на других экранах. */
export async function getPlayerOutfit(db: Db, userId: string) {
  const s = await getWardrobeState(db, userId);
  return wornItems(resolveOutfit(s.owned, s.housing.stage));
}

/**
 * Образ и надетая одежда для персонажа (Главная, облачко помощника): два лёгких запроса,
 * без пересчёта жилья — интерьер здесь не нужен.
 */
export async function getPlayerAppearance(db: Db, userId: string) {
  const [p, owned] = await Promise.all([
    db.profile.findUnique({ where: { userId }, select: { baseLook: true } }),
    db.userItem.findMany({ where: { userId, equipped: true }, select: { itemCode: true, equipped: true }, orderBy: { acquiredAt: "asc" } }),
  ]);
  return { look: parseLook(p?.baseLook) ?? defaultLook, worn: wornItems(resolveOutfit(owned, Number.MAX_SAFE_INTEGER)) };
}
