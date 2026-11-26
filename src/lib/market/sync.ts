// Синхронизация котировок, свечей и календаря с MOEX ISS. Запускается worker'ом.
// Сбой по одной бумаге не мешает остальным; при недоступности ISS старые данные
// не трогаются — они «стареют» (syncedAt), и сайт честно показывает «данные задерживаются».

import { marketData } from "@/config/economy";
import type { Db } from "@/lib/db-client";
import { readCalendar, writeCalendar } from "@/lib/market/calendar-store";
import { calcBeta } from "@/lib/market/beta";
import {
  fetchCalendar,
  fetchCandles,
  fetchIndexDailyCandles,
  fetchQuotes,
  type IssCandle,
  type IssInterval,
  type IssMarket,
} from "@/lib/market/moex";
import { addDays, mskDayKey } from "@/lib/market/time";

const DAY_MS = 24 * 60 * 60 * 1000;

function log(...args: unknown[]) {
  console.log(`[market ${new Date().toISOString()}]`, ...args);
}
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Бумаги, по которым качаем цены и свечи: акции и облигации (у облигаций рынок ISS — bonds). */
async function activeTraded(db: Db) {
  const list = await db.instrument.findMany({
    where: { isActive: true, type: { in: ["STOCK", "BOND"] } },
    select: { id: true, secid: true, board: true, type: true, faceValue: true },
  });
  return list.map((i) => ({ ...i, market: (i.type === "BOND" ? "bonds" : "shares") as IssMarket }));
}

/** Свеча облигации: ISS даёт % от номинала — пересчёт в ₽ за штуку по текущему номиналу. */
function barData(c: IssCandle, face: number | null) {
  const k = face == null ? 1 : face / 100;
  const r = (v: number) => Math.round(v * k * 1e6) / 1e6;
  return { open: r(c.open), high: r(c.high), low: r(c.low), close: r(c.close), volume: BigInt(Math.round(c.volume)) };
}

/** Котировки активных акций и облигаций: один запрос на режим торгов. Обновляет и лот/ISIN, у облигаций — номинал и НКД. */
export async function syncQuotes(db: Db) {
  const instruments = await activeTraded(db);
  const byBoard = new Map<string, typeof instruments>();
  for (const i of instruments) byBoard.set(`${i.market}/${i.board}`, [...(byBoard.get(`${i.market}/${i.board}`) ?? []), i]);

  let updated = 0;
  for (const [key, list] of byBoard) {
    const board = list[0].board;
    let quotes;
    try {
      quotes = await fetchQuotes(board, list.map((i) => i.secid), list[0].market);
    } catch (e) {
      log(`котировки ${key}: ISS недоступен — ${errText(e)}`);
      continue;
    }
    const syncedAt = new Date();
    for (const q of quotes) {
      const inst = list.find((i) => i.secid === q.secid);
      if (!inst) continue;
      try {
        const bond =
          inst.type === "BOND"
            ? {
                ...(q.faceValue != null && { faceValue: q.faceValue }),
                ...(q.accruedInt != null && { accruedInterest: q.accruedInt }),
                ...(q.couponPercent != null && { couponRate: q.couponPercent }),
                ...(q.matDate && { maturityDate: new Date(`${q.matDate}T00:00:00+03:00`) }),
              }
            : {};
        if (q.lotSize || q.isin || Object.keys(bond).length) {
          await db.instrument.update({
            where: { id: inst.id },
            data: { ...(q.lotSize && { lotSize: q.lotSize }), ...(q.isin && { isin: q.isin }), ...bond },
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
          bid: q.bid,
          offer: q.offer,
          bidDepthLots: q.bidDepthLots == null ? null : BigInt(q.bidDepthLots),
          offerDepthLots: q.offerDepthLots == null ? null : BigInt(q.offerDepthLots),
          valueToday: q.valueToday,
          capitalization: q.capitalization,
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
  for (const inst of await activeTraded(db)) {
    // Облигация без номинала (котировки ещё не пришли) — свечи в % не пишем, подождём
    if (inst.market === "bonds" && inst.faceValue == null) continue;
    const face = inst.market === "bonds" ? Number(inst.faceValue) : null;
    try {
      const last = await db.priceBar.findFirst({
        where: { instrumentId: inst.id, interval },
        orderBy: { ts: "desc" },
        select: { ts: true },
      });
      const from = last ? mskDayKey(last.ts) : defaultFrom;
      const res = await fetchCandles(inst.board, inst.secid, interval, from, undefined, inst.market);
      skipped += res.skipped;
      for (const c of res.candles) {
        const data = barData(c, face);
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

const BACKFILL_KEY = "d1_backfill_from";

/**
 * Дневные свечи глубже уже сохранённых (история увеличена в настройках): один раз докачиваем
 * от `from` до самой ранней сохранённой. Что докачано — помним в AppState, чтобы бумаги
 * с короткой историей торгов не запрашивались повторно каждые 5 минут.
 */
async function backfillDaily(db: Db, from: string) {
  const state = await db.appState.findUnique({ where: { key: BACKFILL_KEY } });
  const done = (state?.value ?? {}) as Record<string, string>;
  let changed = false;
  for (const inst of await activeTraded(db)) {
    if (done[inst.secid] && done[inst.secid] <= from) continue;
    if (inst.market === "bonds" && inst.faceValue == null) continue;
    const face = inst.market === "bonds" ? Number(inst.faceValue) : null;
    try {
      const first = await db.priceBar.findFirst({
        where: { instrumentId: inst.id, interval: "D1" },
        orderBy: { ts: "asc" },
        select: { ts: true },
      });
      if (!first) continue; // свечей ещё нет — обычная загрузка начнёт с from
      if (mskDayKey(first.ts) > from) {
        const res = await fetchCandles(inst.board, inst.secid, "D1", from, mskDayKey(first.ts), inst.market);
        for (const c of res.candles) {
          const data = barData(c, face);
          await db.priceBar.upsert({
            where: { instrumentId_interval_ts: { instrumentId: inst.id, interval: "D1", ts: c.ts } },
            create: { instrumentId: inst.id, interval: "D1", ts: c.ts, ...data },
            update: data,
          });
        }
        log(`свечи 1 д ${inst.secid}: докачано в прошлое ${res.candles.length}`);
      }
      done[inst.secid] = from;
      changed = true;
    } catch (e) {
      log(`свечи 1 д ${inst.secid}: докачка — ${errText(e)}`);
    }
  }
  if (changed) {
    await db.appState.upsert({
      where: { key: BACKFILL_KEY },
      create: { key: BACKFILL_KEY, value: done },
      update: { value: done },
    });
  }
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
    ["свечи 1 д в прошлое", () => backfillDaily(db, addDays(today, -history.d1Days))],
    ["очистка", () => cleanupBars(db)],
  ]);
}

/**
 * Бета каждой акции к индексу МосБиржи по дневным свечам за год. Раз в сутки (beta.recalcHours):
 * один запрос индекса к ISS, свечи бумаг — из нашей БД. Мало общих дней — бета null («нет данных»).
 */
export async function syncBeta(db: Db, now = new Date()) {
  const { beta } = marketData;
  const fresh = new Date(now.getTime() - beta.recalcHours * 60 * 60_000);
  const stocks = await db.instrument.findMany({
    where: { isActive: true, type: "STOCK" },
    select: { id: true, secid: true, betaAt: true },
  });
  const due = stocks.filter((s) => !s.betaAt || s.betaAt < fresh);
  if (due.length === 0) return;

  const from = addDays(mskDayKey(now), -beta.days);
  const index = await fetchIndexDailyCandles(beta.indexSecid, from);
  const indexCloses = index.map((c) => ({ day: mskDayKey(c.ts), close: c.close }));
  for (const s of due) {
    try {
      const bars = await db.priceBar.findMany({
        where: { instrumentId: s.id, interval: "D1", ts: { gte: new Date(now.getTime() - beta.days * DAY_MS) } },
        orderBy: { ts: "asc" },
        select: { ts: true, close: true },
      });
      const value = calcBeta(
        bars.map((b) => ({ day: mskDayKey(b.ts), close: Number(b.close) })),
        indexCloses,
        beta.minObservations,
      );
      await db.instrument.update({
        where: { id: s.id },
        data: { beta: value == null ? null : Number(value.toFixed(4)), betaAt: now },
      });
    } catch (e) {
      log(`бета ${s.secid}: ${errText(e)}`);
    }
  }
  log(`бета: пересчитано ${due.length}, индекс ${beta.indexSecid}: ${index.length} дней`);
}

/** Полный цикл: цены и свечи (для ручного запуска и проверок). */
export async function syncMarket(db: Db) {
  await runSteps([["котировки", () => syncQuotes(db)]]);
  await syncBars(db);
}
