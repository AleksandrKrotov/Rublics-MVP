// Отложенные заявки и выплаты по облигациям на настоящей PostgreSQL: резерв и возврат, каждый тип заявки,
// торговые часы, идемпотентность исполнения и выплат, параллельные запросы.
// Нужна база с миграциями: docker compose -f compose.dev.yml up -d && pnpm db:deploy (DATABASE_URL — localhost:5432).
// Нет базы — тесты пропускаются (с сообщением). Данные — свои, с уникальными id, удаляются после.

import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { orders as ordersConfig } from "@/config/economy";
import { Prisma } from "@/generated/prisma/client";
import { creditPayout, processPayouts } from "@/lib/bonds/payouts";
import { createPrismaClient } from "@/lib/db-client";
import { getMarketState } from "@/lib/market/calendar-store";
import { mskDayKey, mskDayStart } from "@/lib/market/time";
import { portfolioStateAt } from "@/lib/portfolio/state";
import { executeMarketOrder, TradeError } from "@/lib/trading/execute";
import { cancelOrder, executeOrder, executePendingOrders, expireOrders, placeOrder } from "@/lib/trading/orders";

process.env.DATABASE_URL ??= "postgresql://rublics:rublics@localhost:5432/rublics";
const db = createPrismaClient();
const available = await db.$queryRaw`SELECT 1 FROM "orders" LIMIT 1`.then(
  () => true,
  () => false,
);
if (!available) console.warn("orders-db: нет базы с миграциями на DATABASE_URL — тесты пропущены");

// Среда, 25.11.2026, 12:00 МСК — торги идут (обычный будний день)
const OPEN = new Date("2026-11-25T09:00:00Z");
// Суббота, 28.11.2026, 03:00 МСК — торгов нет
const CLOSED = new Date("2026-11-28T00:00:00Z");

const tag = randomUUID().slice(0, 8).toUpperCase();
const created = { users: [] as string[], instruments: [] as string[] };

async function newPlayer(cash = 100_000) {
  const user = await db.user.create({
    data: { publicId: randomInt(10_000_000, 99_999_999), email: `orders-${randomUUID()}@rublics.test` },
  });
  created.users.push(user.id);
  const p = await db.portfolio.create({ data: { userId: user.id, cash } });
  await db.ledgerEntry.create({
    data: { userId: user.id, portfolioId: p.id, currency: "RUBLIK", amount: cash, balanceAfter: cash, source: "START_CAPITAL", idempotencyKey: "start", createdAt: new Date(OPEN.getTime() - 86_400_000) },
  });
  await db.assetClassUnlock.create({ data: { userId: user.id, assetClass: "BOND" } });
  return { userId: user.id, portfolioId: p.id };
}

async function newInstrument(type: "STOCK" | "BOND", last: number) {
  const secid = `T${type[0]}${tag}${created.instruments.length}`;
  const inst = await db.instrument.create({
    data: {
      secid,
      board: type === "BOND" ? "TQOB" : "TQBR",
      name: secid,
      shortName: secid,
      type,
      lotSize: 1,
      ...(type === "BOND" && { faceValue: 1000, accruedInterest: 10 }),
    },
  });
  created.instruments.push(inst.id);
  await db.quote.create({ data: { instrumentId: inst.id, last, syncedAt: OPEN } });
  return inst;
}

const setPrice = (instrumentId: string, last: number, syncedAt = OPEN) =>
  db.quote.update({ where: { instrumentId }, data: { last, syncedAt } });

async function money(portfolioId: string) {
  const p = await db.portfolio.findUniqueOrThrow({ where: { id: portfolioId } });
  const sum = await db.ledgerEntry.aggregate({ where: { portfolioId, currency: "RUBLIK" }, _sum: { amount: true } });
  return { cash: p.cash.toFixed(2), reserved: p.reserved.toFixed(2), ledger: (sum._sum.amount ?? new Prisma.Decimal(0)).toFixed(2) };
}

const order = (secid: string, side: "BUY" | "SELL", type: "LIMIT" | "STOP_LOSS" | "TAKE_PROFIT" | "STOP_BUY", lots: number, price: string) => ({
  secid,
  side,
  type,
  lots,
  price,
  clientOrderId: randomUUID(),
});

const buyNow = (userId: string, secid: string, lots: number) =>
  executeMarketOrder(db, userId, { secid, side: "BUY", lots, clientOrderId: randomUUID() }, { now: OPEN });

afterAll(async () => {
  if (!available) return;
  await db.user.deleteMany({ where: { id: { in: created.users } } });
  await db.instrumentPayout.deleteMany({ where: { instrumentId: { in: created.instruments } } });
  await db.instrument.deleteMany({ where: { id: { in: created.instruments } } });
  await db.$disconnect();
});

describe.skipIf(!available)("отложенные заявки (БД)", () => {
  let stock: Awaited<ReturnType<typeof newInstrument>>;
  beforeAll(async () => {
    stock = await newInstrument("STOCK", 100);
  });

  it("лимитная покупка: резерв в журнале, исполнение по цене ISS, возврат резерва, второй раз не исполняется", async () => {
    const { userId, portfolioId } = await newPlayer();
    const placed = await placeOrder(db, userId, order(stock.secid, "BUY", "LIMIT", 10, "95"), OPEN);
    expect(placed.reservedCash).toBe("950.48"); // 950 + комиссия 0,475 → 0,48
    let m = await money(portfolioId);
    expect(m).toEqual({ cash: "99049.52", reserved: "950.48", ledger: "99049.52" }); // свободные = сумма журнала

    // Стоимость портфеля резерв считает своим
    const state = await portfolioStateAt(db, portfolioId, new Date(OPEN.getTime() + 1));
    expect(state.total.toFixed(2)).toBe("100000.00");

    const status = async () => (await db.order.findUniqueOrThrow({ where: { id: placed.orderId } })).status;
    await setPrice(stock.id, 96);
    await executePendingOrders(db, OPEN);
    expect(await status()).toBe("NEW");

    await setPrice(stock.id, 94.5);
    expect((await executePendingOrders(db, OPEN)).filled).toBeGreaterThanOrEqual(1);
    expect(await status()).toBe("FILLED");
    const trade = await db.trade.findFirstOrThrow({ where: { orderId: placed.orderId } });
    expect(trade.price.toString()).toBe("94.5");
    m = await money(portfolioId);
    expect(m.reserved).toBe("0.00");
    expect(m.cash).toBe(m.ledger);
    expect(m.cash).toBe("99054.53"); // 100 000 − 945 − 0,47

    // Повторный проход worker'а и прямой вызов — ничего не делают
    await executePendingOrders(db, OPEN);
    expect(await executeOrder(db, placed.orderId, OPEN)).toBe("SKIPPED");
    expect(await db.trade.count({ where: { orderId: placed.orderId } })).toBe(1);
    const keys = await db.ledgerEntry.findMany({ where: { refId: placed.orderId }, select: { source: true } });
    expect(keys.map((k) => k.source).sort()).toEqual(["COMMISSION", "ORDER_RELEASE", "ORDER_RESERVE", "TRADE"]);
    await setPrice(stock.id, 100);
  });

  it("вне торговых часов заявки не исполняются", async () => {
    const { userId } = await newPlayer();
    const placed = await placeOrder(db, userId, order(stock.secid, "BUY", "LIMIT", 1, "100"), OPEN);
    await setPrice(stock.id, 100, CLOSED);
    expect(await executePendingOrders(db, CLOSED)).toEqual({ filled: 0, rejected: 0, filledUserIds: [] }); // биржа закрыта — даже не смотрим
    expect((await db.order.findUniqueOrThrow({ where: { id: placed.orderId } })).status).toBe("NEW");
    // Устаревшие данные во время торгов — тоже нет
    await setPrice(stock.id, 100, new Date(OPEN.getTime() - 60 * 60_000));
    expect(await executeOrder(db, placed.orderId, OPEN)).toBe("SKIPPED");
    await setPrice(stock.id, 100);
    await cancelOrder(db, userId, placed.orderId, OPEN);
  });

  it("выставлена при закрытой бирже — ждёт открытия и исполняется во время торгов; лимитная доживает до дня открытия", async () => {
    const { userId, portfolioId } = await newPlayer();
    await setPrice(stock.id, 100, CLOSED);
    // Рыночная при закрытой бирже — отказ, отложенная — принимается
    await expect(
      executeMarketOrder(db, userId, { secid: stock.secid, side: "BUY", lots: 1, clientOrderId: randomUUID() }, { now: CLOSED }),
    ).rejects.toMatchObject({ code: "MARKET_CLOSED" });
    const placed = await placeOrder(db, userId, order(stock.secid, "BUY", "LIMIT", 2, "100"), CLOSED);
    expect(await executePendingOrders(db, CLOSED)).toEqual({ filled: 0, rejected: 0, filledUserIds: [] });

    const state = await getMarketState(db, CLOSED);
    expect(state.open).toBe(false);
    const opensAt = state.opensAt!;
    const row = await db.order.findUniqueOrThrow({ where: { id: placed.orderId } });
    expect(row.status).toBe("NEW");
    expect(mskDayKey(new Date(row.expiresAt!.getTime() - 1))).toBe(mskDayKey(opensAt)); // до конца дня открытия
    expect(await expireOrders(db, opensAt)).toBe(0);

    // Торги открылись, цена свежая — исполнилась
    const during = new Date(opensAt.getTime() + 30 * 60_000);
    await setPrice(stock.id, 99, during);
    expect((await executePendingOrders(db, during)).filled).toBeGreaterThanOrEqual(1);
    expect((await db.order.findUniqueOrThrow({ where: { id: placed.orderId } })).status).toBe("FILLED");
    const trade = await db.trade.findFirstOrThrow({ where: { portfolioId, orderId: placed.orderId } });
    expect(trade.price.toFixed(2)).toBe("99.00");
    const m = await money(portfolioId);
    expect(m.reserved).toBe("0.00");
    expect(m.cash).toBe(m.ledger);
    await setPrice(stock.id, 100);
  });

  it("стоп-лосс: бумаги в резерве нельзя продать второй раз; срабатывает при падении", async () => {
    const { userId, portfolioId } = await newPlayer();
    await buyNow(userId, stock.secid, 5);
    await expect(placeOrder(db, userId, order(stock.secid, "SELL", "STOP_LOSS", 5, "101"), OPEN)).rejects.toMatchObject({ code: "BAD_PRICE" });
    const sl = await placeOrder(db, userId, order(stock.secid, "SELL", "STOP_LOSS", 5, "90"), OPEN);
    expect(sl.reservedQty).toBe(5);
    await expect(
      executeMarketOrder(db, userId, { secid: stock.secid, side: "SELL", lots: 1, clientOrderId: randomUUID() }, { now: OPEN }),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_SHARES" });
    await expect(placeOrder(db, userId, order(stock.secid, "SELL", "TAKE_PROFIT", 1, "120"), OPEN)).rejects.toMatchObject({
      code: "INSUFFICIENT_SHARES",
    });

    await setPrice(stock.id, 89);
    expect(await executeOrder(db, sl.orderId, OPEN)).toBe("FILLED");
    expect(await db.position.findFirst({ where: { portfolioId, instrumentId: stock.id } })).toBeNull();
    const m = await money(portfolioId);
    expect(m.cash).toBe(m.ledger);
    await setPrice(stock.id, 100);
  });

  it("тейк-профит: продажа при росте, часть позиции остаётся", async () => {
    const { userId, portfolioId } = await newPlayer();
    await buyNow(userId, stock.secid, 10);
    const tp = await placeOrder(db, userId, order(stock.secid, "SELL", "TAKE_PROFIT", 4, "110"), OPEN);
    await setPrice(stock.id, 112);
    expect(await executeOrder(db, tp.orderId, OPEN)).toBe("FILLED");
    const pos = await db.position.findFirstOrThrow({ where: { portfolioId, instrumentId: stock.id } });
    expect(pos.quantity).toBe(6);
    expect(pos.reservedQty).toBe(0);
    await setPrice(stock.id, 100);
  });

  it("стоп на покупку: резерв = уровень + 5%; не хватило при исполнении — отклонена, резерв вернулся", async () => {
    const { userId, portfolioId } = await newPlayer(1_100);
    const sb = await placeOrder(db, userId, order(stock.secid, "BUY", "STOP_BUY", 10, "104"), OPEN);
    expect(Number(sb.reservedCash)).toBeCloseTo(104 * 1.05 * 10 * 1.0005, 1);
    // Цена улетела выше резерва и всех денег: 10 × 115 > 1 100
    await setPrice(stock.id, 115);
    expect(await executeOrder(db, sb.orderId, OPEN)).toBe("REJECTED");
    const o = await db.order.findUniqueOrThrow({ where: { id: sb.orderId } });
    expect(o.status).toBe("REJECTED");
    expect(o.rejectReason).toContain("Не хватает");
    expect(await money(portfolioId)).toEqual({ cash: "1100.00", reserved: "0.00", ledger: "1100.00" });

    // Обычный случай: сработало и исполнилось
    const sb2 = await placeOrder(db, userId, order(stock.secid, "BUY", "STOP_BUY", 5, "120"), OPEN);
    await setPrice(stock.id, 121);
    expect(await executeOrder(db, sb2.orderId, OPEN)).toBe("FILLED");
    const m = await money(portfolioId);
    expect(m.reserved).toBe("0.00");
    expect(m.cash).toBe(m.ledger);
    await setPrice(stock.id, 100);
  });

  it("удаление: резерв возвращается один раз, повтор — без изменений, чужую заявку не удалить", async () => {
    const a = await newPlayer();
    const b = await newPlayer();
    const placed = await placeOrder(db, a.userId, order(stock.secid, "BUY", "LIMIT", 3, "90"), OPEN);
    await expect(cancelOrder(db, b.userId, placed.orderId, OPEN)).rejects.toMatchObject({ code: "ORDER_NOT_FOUND", status: 404 });
    expect((await cancelOrder(db, a.userId, placed.orderId, OPEN)).changed).toBe(true);
    expect((await cancelOrder(db, a.userId, placed.orderId, OPEN)).changed).toBe(false);
    expect(await money(a.portfolioId)).toEqual({ cash: "100000.00", reserved: "0.00", ledger: "100000.00" });
    expect(await db.ledgerEntry.count({ where: { refId: placed.orderId, source: "ORDER_RELEASE" } })).toBe(1);
  });

  it("повтор того же ключа — та же заявка; другой параметр — ORDER_KEY_REUSED", async () => {
    const { userId, portfolioId } = await newPlayer();
    const input = order(stock.secid, "BUY", "LIMIT", 2, "90");
    const [first, again] = await Promise.all([placeOrder(db, userId, input, OPEN), placeOrder(db, userId, input, OPEN)]);
    expect(first.orderId).toBe(again.orderId);
    expect([first.replayed, again.replayed].sort()).toEqual([false, true]);
    await expect(placeOrder(db, userId, { ...input, lots: 3 }, OPEN)).rejects.toMatchObject({ code: "ORDER_KEY_REUSED" });
    expect((await money(portfolioId)).reserved).toBe("180.09");
  });

  it("истечение: лимитная — в конце дня, резерв возвращается, повторно не истекает", async () => {
    const { userId, portfolioId } = await newPlayer();
    const placed = await placeOrder(db, userId, order(stock.secid, "BUY", "LIMIT", 1, "90"), OPEN);
    expect(await expireOrders(db, OPEN)).toBe(0);
    const nextDay = mskDayStart("2026-11-26");
    expect(await expireOrders(db, nextDay)).toBeGreaterThanOrEqual(1);
    expect((await db.order.findUniqueOrThrow({ where: { id: placed.orderId } })).status).toBe("EXPIRED");
    expect(await expireOrders(db, nextDay)).toBe(0);
    expect(await money(portfolioId)).toEqual({ cash: "100000.00", reserved: "0.00", ledger: "100000.00" });
    // Истёкшую не исполнить
    await setPrice(stock.id, 80);
    expect(await executeOrder(db, placed.orderId, nextDay)).toBe("SKIPPED");
    await setPrice(stock.id, 100);
  });

  it("параллельно: двойное исполнение и исполнение против удаления — ровно одно действие", async () => {
    const { userId, portfolioId } = await newPlayer();
    const o1 = await placeOrder(db, userId, order(stock.secid, "BUY", "LIMIT", 2, "100"), OPEN);
    const r = await Promise.all([executeOrder(db, o1.orderId, OPEN), executeOrder(db, o1.orderId, OPEN)]);
    expect(r.sort()).toEqual(["FILLED", "SKIPPED"]);
    expect(await db.trade.count({ where: { orderId: o1.orderId } })).toBe(1);

    const o2 = await placeOrder(db, userId, order(stock.secid, "BUY", "LIMIT", 2, "100"), OPEN);
    const [exec, cancel] = await Promise.all([executeOrder(db, o2.orderId, OPEN), cancelOrder(db, userId, o2.orderId, OPEN)]);
    const status = (await db.order.findUniqueOrThrow({ where: { id: o2.orderId } })).status;
    expect(exec === "FILLED" ? status === "FILLED" && !cancel.changed : status === "CANCELLED" && cancel.changed).toBe(true);
    expect(await db.ledgerEntry.count({ where: { refId: o2.orderId, source: "ORDER_RELEASE" } })).toBe(1);
    const m = await money(portfolioId);
    expect(m.reserved).toBe("0.00");
    expect(m.cash).toBe(m.ledger);
  });

  it(`не больше ${ordersConfig.maxActive} активных заявок`, async () => {
    const { userId } = await newPlayer();
    for (let i = 0; i < ordersConfig.maxActive; i++) await placeOrder(db, userId, order(stock.secid, "BUY", "LIMIT", 1, "60"), OPEN);
    await expect(placeOrder(db, userId, order(stock.secid, "BUY", "LIMIT", 1, "60"), OPEN)).rejects.toBeInstanceOf(TradeError);
  });
});

describe.skipIf(!available)("облигации: НКД и выплаты (БД)", () => {
  it("покупка с НКД, купон на дату фиксации — один раз; погашение закрывает позицию", async () => {
    const bond = await newInstrument("BOND", 950);
    const holder = await newPlayer();
    const late = await newPlayer();
    const res = await buyNow(holder.userId, bond.secid, 3);
    expect(res.accrued).toBe("30"); // НКД 10 ₽ × 3
    expect((await money(holder.portfolioId)).cash).toBe("97118.57"); // 2 850 + НКД 30 + комиссия 1,43 (от 2 850, без НКД)

    // Купон: фиксация — день покупки, выплата — тоже
    const coupon = await db.instrumentPayout.create({
      data: { instrumentId: bond.id, type: "COUPON", recordDate: mskDayStart("2026-11-25"), payDate: mskDayStart("2026-11-25"), amountPerUnit: 35.4 },
    });
    // Купивший после дня фиксации купон не получает
    await setPrice(bond.id, 950, new Date("2026-11-26T09:00:00Z"));
    await executeMarketOrder(db, late.userId, { secid: bond.secid, side: "BUY", lots: 1, clientOrderId: randomUUID() }, {
      now: new Date("2026-11-26T09:00:00Z"),
    });
    const after = new Date("2026-11-26T10:00:00Z");
    expect(await processPayouts(db, after)).toBeGreaterThanOrEqual(1);
    expect(await processPayouts(db, after)).toBe(0);
    expect(await creditPayout(db, coupon, holder.portfolioId, 3, after)).toBe(false); // ключ payout:<id> — один раз
    const credited = await db.ledgerEntry.findMany({ where: { refId: coupon.id, source: "PAYOUT" } });
    expect(credited.map((c) => [c.userId, c.amount.toFixed(2), c.refType])).toEqual([[holder.userId, "106.20", "COUPON"]]);
    expect((await db.instrumentPayout.findUniqueOrThrow({ where: { id: coupon.id } })).paidAt).not.toBeNull();

    // Погашение: номинал за все бумаги в портфеле, позиция закрыта, заявки на продажу отменены
    const tp = await placeOrder(db, holder.userId, order(bond.secid, "SELL", "TAKE_PROFIT", 3, "1000"), after);
    await db.instrumentPayout.create({
      data: { instrumentId: bond.id, type: "REDEMPTION", recordDate: mskDayStart("2026-11-26"), payDate: mskDayStart("2026-11-27"), amountPerUnit: 1000 },
    });
    const day = new Date("2026-11-27T10:00:00Z");
    await processPayouts(db, day);
    expect(await db.position.findFirst({ where: { portfolioId: holder.portfolioId, instrumentId: bond.id } })).toBeNull();
    expect((await db.order.findUniqueOrThrow({ where: { id: tp.orderId } })).status).toBe("CANCELLED");
    const red = await db.trade.findFirstOrThrow({ where: { portfolioId: holder.portfolioId, note: "REDEMPTION" } });
    expect(red.quantity).toBe(3);
    const m = await money(holder.portfolioId);
    expect(m.cash).toBe(m.ledger);
    // Состав «по сделкам» тоже пуст: снимок не увидит погашенную облигацию
    const state = await portfolioStateAt(db, holder.portfolioId, new Date(day.getTime() + 1));
    expect(state.holdings.find((h) => h.instrumentId === bond.id)).toBeUndefined();
    expect(state.total.toFixed(2)).toBe(m.cash);
  });

  it("стоимость позиции = (цена + НКД) × штук; давний момент — НКД по расписанию купонов", async () => {
    const bond = await newInstrument("BOND", 950); // НКД из ISS — 10 ₽
    const p = await newPlayer();
    await buyNow(p.userId, bond.secid, 2);
    const m = await money(p.portfolioId);
    // Недавний момент — текущий НКД из ISS
    const now = new Date(OPEN.getTime() + 60 * 60_000);
    const fresh = await portfolioStateAt(db, p.portfolioId, now, now);
    const h = fresh.holdings.find((x) => x.instrumentId === bond.id)!;
    expect(h.accrued.toFixed(2)).toBe("10.00");
    expect(h.value.toFixed(2)).toBe("1920.00"); // (950 + 10) × 2
    expect(fresh.total.toFixed(2)).toBe(new Prisma.Decimal(m.ledger).plus(1920).toFixed(2));

    // Давний момент: купоны 01.10 и 31.12 по 40 ₽, середина периода — НКД ≈ 20 ₽
    await db.instrumentPayout.createMany({
      data: [
        { instrumentId: bond.id, type: "COUPON", recordDate: mskDayStart("2026-09-30"), payDate: mskDayStart("2026-10-01"), amountPerUnit: 40 },
        { instrumentId: bond.id, type: "COUPON", recordDate: mskDayStart("2026-12-30"), payDate: mskDayStart("2026-12-31"), amountPerUnit: 40 },
      ],
    });
    const later = new Date(now.getTime() + 10 * 86_400_000);
    const old = await portfolioStateAt(db, p.portfolioId, now, later);
    const oh = old.holdings.find((x) => x.instrumentId === bond.id)!;
    expect(Number(oh.accrued)).toBeGreaterThan(20);
    expect(Number(oh.accrued)).toBeLessThan(25); // 25.11 — 55 из 91 дня → ≈ 24,2
  });

  it("погашенная облигация: новые заявки отклоняются, позиция остаётся", async () => {
    const bond = await newInstrument("BOND", 1000);
    const p = await newPlayer();
    await buyNow(p.userId, bond.secid, 1);
    const buyOrder = await placeOrder(db, p.userId, order(bond.secid, "BUY", "LIMIT", 1, "1000"), OPEN);
    await db.instrument.update({ where: { id: bond.id }, data: { maturityDate: mskDayStart("2026-11-25") } });
    await expect(
      executeMarketOrder(db, p.userId, { secid: bond.secid, side: "SELL", lots: 1, clientOrderId: randomUUID() }, { now: OPEN }),
    ).rejects.toMatchObject({ code: "INSTRUMENT_MATURED", status: 409 });
    await expect(placeOrder(db, p.userId, order(bond.secid, "SELL", "TAKE_PROFIT", 1, "1100"), OPEN)).rejects.toMatchObject({
      code: "INSTRUMENT_MATURED",
    });
    // Заявка, выставленная до погашения, не исполняется: отклонена, резерв вернулся
    expect(await executeOrder(db, buyOrder.orderId, OPEN)).toBe("REJECTED");
    const m = await money(p.portfolioId);
    expect(m.reserved).toBe("0.00");
    expect(m.cash).toBe(m.ledger);
    expect((await db.position.findFirstOrThrow({ where: { portfolioId: p.portfolioId, instrumentId: bond.id } })).quantity).toBe(1);
  });
});
