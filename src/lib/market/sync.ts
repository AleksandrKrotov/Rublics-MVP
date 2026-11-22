// Синхронизация котировок и свечей с MOEX ISS. Запускается worker'ом.

import { marketData } from "@/config/economy";
import type { Db } from "@/lib/db-client";
import { fetchCandles, fetchQuotes, type IssInterval } from "@/lib/market/moex";
import { addDays, mskDayKey } from "@/lib/market/time";

const DAY_MS = 24 * 60 * 60 * 1000;

function log(...args: unknown[]) {
  console.log(`[market ${new Date().toISOString()}]`, ...args);
}

/** Котировки всех активных акций: один запрос на режим торгов. Обновляет и лот/ISIN. */
export async function syncQuotes(db: Db) {
  const instruments = await db.instrument.findMany({
    where: { isActive: true, type: "STOCK" },
    select: { id: true, secid: true, board: true },
  });
  const byBoard = new Map<string, typeof instruments>();
  for (const i of instruments) byBoard.set(i.board, [...(byBoard.get(i.board) ?? []), i]);

  let updated = 0;
  for (const [board, list] of byBoard) {
    const quotes = await fetchQuotes(board, list.map((i) => i.secid));
    const syncedAt = new Date();
    for (const q of quotes) {
      const inst = list.find((i) => i.secid === q.secid);
      if (!inst) continue;
      if (q.lotSize || q.isin) {
        await db.instrument.update({
          where: { id: inst.id },
          data: { ...(q.lotSize && { lotSize: q.lotSize }), ...(q.isin && { isin: q.isin }) },
        });
      }
      // Нет цены — не пишем ничего: лучше «нет данных», чем выдуманная котировка.
      if (q.last == null) continue;
      const data = {
        last: q.last,
        prevClose: q.prevClose,
        changePct: q.changePct,
        tradingStatus: q.tradingStatus,
        priceAt: q.priceAt,
        syncedAt,
      };
      await db.quote.upsert({
        where: { instrumentId: inst.id },
        create: { instrumentId: inst.id, ...data },
        update: data,
      });
      updated++;
    }
  }
  log(`котировки: ${updated}/${instruments.length}`);
}

/**
 * Свечи интервала; upsert по (инструмент, интервал, время).
 * Первый раз — с defaultFrom, дальше — с дня последней сохранённой свечи
 * (её день перекачивается: незакрытая свеча обновится).
 */
async function syncInterval(db: Db, interval: IssInterval, defaultFrom: string) {
  const instruments = await db.instrument.findMany({
    where: { isActive: true, type: "STOCK" },
    select: { id: true, secid: true, board: true },
  });
  let total = 0;
  for (const inst of instruments) {
    const last = await db.priceBar.findFirst({
      where: { instrumentId: inst.id, interval },
      orderBy: { ts: "desc" },
      select: { ts: true },
    });
    const from = last ? mskDayKey(last.ts) : defaultFrom;
    const candles = await fetchCandles(inst.board, inst.secid, interval, from);
    for (const c of candles) {
      const data = { open: c.open, high: c.high, low: c.low, close: c.close, volume: BigInt(Math.round(c.volume)) };
      await db.priceBar.upsert({
        where: { instrumentId_interval_ts: { instrumentId: inst.id, interval, ts: c.ts } },
        create: { instrumentId: inst.id, interval, ts: c.ts, ...data },
        update: data,
      });
    }
    total += candles.length;
  }
  log(`свечи ${interval}: ${total}`);
}

/** Удаляем мелкие свечи старше срока хранения. */
async function cleanupBars(db: Db) {
  const now = Date.now();
  await db.priceBar.deleteMany({
    where: { interval: "M10", ts: { lt: new Date(now - marketData.retention.m10Days * DAY_MS) } },
  });
  await db.priceBar.deleteMany({
    where: { interval: "H1", ts: { lt: new Date(now - marketData.retention.h1Days * DAY_MS) } },
  });
}

/** Полный цикл синхронизации. Ошибки по одной части не мешают остальным. */
export async function syncMarket(db: Db) {
  const today = mskDayKey(new Date());
  const { history } = marketData;
  const steps: [string, () => Promise<void>][] = [
    ["котировки", () => syncQuotes(db)],
    ["свечи 10 мин", () => syncInterval(db, "M10", addDays(today, -history.m10Days))],
    ["свечи 1 ч", () => syncInterval(db, "H1", addDays(today, -history.h1Days))],
    ["свечи 1 д", () => syncInterval(db, "D1", addDays(today, -history.d1Days))],
    ["очистка", () => cleanupBars(db)],
  ];
  for (const [name, run] of steps) {
    try {
      await run();
    } catch (error) {
      log(`ошибка (${name}):`, error instanceof Error ? error.message : error);
    }
  }
}
