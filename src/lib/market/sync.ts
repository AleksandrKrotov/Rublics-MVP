// Синхронизация котировок, свечей и календаря с MOEX ISS. Запускается worker'ом.
// Сбой по одной бумаге не мешает остальным; при недоступности ISS старые данные
// не трогаются — они «стареют» (syncedAt), и сайт честно показывает «данные задерживаются».

import { marketData } from "@/config/economy";
import type { Db } from "@/lib/db-client";
import { readCalendar, writeCalendar } from "@/lib/market/calendar-store";
import { fetchCalendar, fetchCandles, fetchQuotes, type IssInterval } from "@/lib/market/moex";
import { addDays, mskDayKey } from "@/lib/market/time";

const DAY_MS = 24 * 60 * 60 * 1000;

function log(...args: unknown[]) {
  console.log(`[market ${new Date().toISOString()}]`, ...args);
}
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function activeStocks(db: Db) {
  return db.instrument.findMany({
    where: { isActive: true, type: "STOCK" },
    select: { id: true, secid: true, board: true },
  });
}

/** Котировки всех активных акций: один запрос на режим торгов. Обновляет и лот/ISIN. */
export async function syncQuotes(db: Db) {
  const instruments = await activeStocks(db);
  const byBoard = new Map<string, typeof instruments>();
  for (const i of instruments) byBoard.set(i.board, [...(byBoard.get(i.board) ?? []), i]);

  let updated = 0;
  for (const [board, list] of byBoard) {
    let quotes;
    try {
      quotes = await fetchQuotes(board, list.map((i) => i.secid));
    } catch (e) {
      log(`котировки ${board}: ISS недоступен — ${errText(e)}`);
      continue;
    }
    const syncedAt = new Date();
    for (const q of quotes) {
      const inst = list.find((i) => i.secid === q.secid);
      if (!inst) continue;
      try {
        if (q.lotSize || q.isin) {
          await db.instrument.update({
            where: { id: inst.id },
            data: { ...(q.lotSize && { lotSize: q.lotSize }), ...(q.isin && { isin: q.isin }) },
          });
        }
        // Нет корректной цены — не пишем ничего: старая котировка устареет, сделки закроются.
        if (q.last == null) {
          log(`котировки ${q.secid}: нет корректной цены, пропуск`);
          continue;
        }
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
      } catch (e) {
        log(`котировки ${q.secid}: ошибка записи — ${errText(e)}`);
      }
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
  let total = 0;
  let skipped = 0;
  let failed = 0;
  for (const inst of await activeStocks(db)) {
    try {
      const last = await db.priceBar.findFirst({
        where: { instrumentId: inst.id, interval },
        orderBy: { ts: "desc" },
        select: { ts: true },
      });
      const from = last ? mskDayKey(last.ts) : defaultFrom;
      const res = await fetchCandles(inst.board, inst.secid, interval, from);
      skipped += res.skipped;
      for (const c of res.candles) {
        const data = { open: c.open, high: c.high, low: c.low, close: c.close, volume: BigInt(Math.round(c.volume)) };
        await db.priceBar.upsert({
          where: { instrumentId_interval_ts: { instrumentId: inst.id, interval, ts: c.ts } },
          create: { instrumentId: inst.id, interval, ts: c.ts, ...data },
          update: data,
        });
      }
      total += res.candles.length;
    } catch (e) {
      failed++;
      log(`свечи ${interval} ${inst.secid}: ${errText(e)}`);
    }
  }
  log(`свечи ${interval}: ${total}${skipped ? `, отброшено битых: ${skipped}` : ""}${failed ? `, бумаг с ошибкой: ${failed}` : ""}`);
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

/**
 * Календарь торгов. Скачиваем, только если его нет или он старше calendarRefreshHours —
 * поэтому вызывать можно часто: после сбоя повтор будет на следующем тике, а не через 6 часов.
 * ISS не ответил или ответил мусором — оставляем прежний.
 */
export async function syncCalendar(db: Db, now = new Date()) {
  const current = await readCalendar(db);
  const ageMs = current ? now.getTime() - new Date(current.fetchedAt).getTime() : Infinity;
  if (ageMs < marketData.calendarRefreshHours * 60 * 60_000) return;

  const calendar = await fetchCalendar();
  if (!calendar) {
    log("календарь: некорректный ответ ISS, оставляем прежний");
    return;
  }
  await writeCalendar(db, calendar);
  log(`календарь: исключений ${Object.keys(calendar.exceptions).length}`);
}

async function runSteps(steps: [string, () => Promise<void>][]) {
  for (const [name, run] of steps) {
    try {
      await run();
    } catch (error) {
      log(`ошибка (${name}):`, errText(error));
    }
  }
}

/** Свечи всех интервалов и очистка старых. Ошибки по одной части не мешают остальным. */
export async function syncBars(db: Db) {
  const today = mskDayKey(new Date());
  const { history } = marketData;
  await runSteps([
    ["свечи 10 мин", () => syncInterval(db, "M10", addDays(today, -history.m10Days))],
    ["свечи 1 ч", () => syncInterval(db, "H1", addDays(today, -history.h1Days))],
    ["свечи 1 д", () => syncInterval(db, "D1", addDays(today, -history.d1Days))],
    ["очистка", () => cleanupBars(db)],
  ]);
}

/** Полный цикл: цены и свечи (для ручного запуска и проверок). */
export async function syncMarket(db: Db) {
  await runSteps([["котировки", () => syncQuotes(db)]]);
  await syncBars(db);
}
