// Клиент MOEX ISS (iss.moex.com): бесплатные данные с задержкой 15 минут.
// Вызывается только с сервера (worker); браузер к Мосбирже не ходит.
// Всё, что пришло от ISS, проверяется: мусор (не число, ≤ 0, кривая дата) отбрасывается,
// а не попадает в базу. Лучше «нет данных», чем неверная цена.

import { marketData } from "@/config/economy";
import { issFetch } from "@/lib/market/iss-tls";
import type { MarketCalendar } from "@/lib/market/schedule";
import { parseMsk } from "@/lib/market/time";

const ISS = "https://iss.moex.com/iss";
/** Рынок ISS по классу бумаги: акции — shares, облигации — bonds. */
export type IssMarket = "shares" | "bonds";
const marketUrl = (market: IssMarket) => `${ISS}/engines/stock/markets/${market}`;
/** Защита от бесконечного листания, если ISS начнёт отдавать одно и то же. */
const MAX_CANDLE_PAGES = 20;

type IssTable = { columns: string[]; data: unknown[][] };

export async function issGet(url: string): Promise<Record<string, unknown>> {
  // Только issFetch: доверие к сертификату Минцифры — лишь для iss.moex.com (iss-tls.ts)
  const res = await issFetch(url, {
    headers: { "User-Agent": "rublics-mvp" },
    signal: AbortSignal.timeout(marketData.requestTimeoutSeconds * 1000),
  });
  if (!res.ok) throw new Error(`ISS ${res.status} ${url}`);
  const json: unknown = await res.json();
  if (!json || typeof json !== "object") throw new Error(`ISS: неожиданный ответ ${url}`);
  return json as Record<string, unknown>;
}

function isTable(t: unknown): t is IssTable {
  return (
    !!t &&
    typeof t === "object" &&
    Array.isArray((t as IssTable).columns) &&
    Array.isArray((t as IssTable).data) &&
    (t as IssTable).data.every(Array.isArray)
  );
}

/** Таблица ISS → строки-объекты. Нет таблицы или она кривая — пусто. */
export function rows(table: unknown): Record<string, unknown>[] {
  if (!isTable(table)) return [];
  return table.data.map((r) => Object.fromEntries(table.columns.map((c, i) => [c, r[i]])));
}

const finite = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** Цена: только конечное число больше нуля. */
export const price = (v: unknown) => {
  const n = finite(v);
  return n != null && n > 0 ? n : null;
};
const str = (v: unknown) => (typeof v === "string" && v ? v : null);
/** Время ISS (МСК) → Date; кривая строка → null. */
export function mskDate(v: unknown): Date | null {
  const s = str(v);
  if (!s || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) return null;
  const d = parseMsk(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export type IssQuote = {
  secid: string;
  board: string;
  lotSize: number | null;
  isin: string | null;
  /** Последняя цена; если сегодня сделок не было — цена закрытия предыдущего дня. */
  last: number | null;
  prevClose: number | null;
  changePct: number | null;
  tradingStatus: string | null;
  priceAt: Date | null;
  /** Мини-стакан: лучшие цены и все заявки в очереди, лотов. Вне торгов ISS отдаёт null. */
  bid: number | null;
  offer: number | null;
  bidDepthLots: number | null;
  offerDepthLots: number | null;
  /** Оборот за день, ₽. */
  valueToday: number | null;
  /** Капитализация выпуска, ₽. */
  capitalization: number | null;
  /** Облигации: номинал, НКД на штуку (₽), купон % годовых, дата погашения (YYYY-MM-DD). Цены у облигаций в ISS — % от номинала. */
  faceValue: number | null;
  accruedInt: number | null;
  couponPercent: number | null;
  matDate: string | null;
};

const dayStr = (v: unknown) => {
  const s = str(v);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) && s !== "0000-00-00" ? s : null;
};

/**
 * Облигация: цены ISS (% от номинала) → ₽ за штуку по текущему номиналу.
 * Нет номинала — цен нет (лучше «нет данных», чем неверная цена). Изменение в % не меняется.
 */
export function bondQuoteToRub(q: IssQuote): IssQuote {
  const f = q.faceValue;
  const rub = (v: number | null) => (v == null || f == null ? null : Math.round(((v * f) / 100) * 1e6) / 1e6);
  return { ...q, last: rub(q.last), prevClose: rub(q.prevClose), bid: rub(q.bid), offer: rub(q.offer), capitalization: null };
}

/** Целое число ≥ 0 (объёмы, лоты); иначе null. */
const count = (v: unknown) => {
  const n = finite(v);
  return n != null && n >= 0 && Number.isInteger(n) ? n : null;
};
/** Сумма ≥ 0; иначе null. */
const amount = (v: unknown) => {
  const n = finite(v);
  return n != null && n >= 0 ? n : null;
};

/** Разбор ответа securities+marketdata (отдельно — чтобы проверять тестами). */
export function parseQuotes(json: Record<string, unknown>): IssQuote[] {
  const market = new Map(rows(json.marketdata).map((r) => [r.SECID, r]));
  const out: IssQuote[] = [];
  for (const s of rows(json.securities)) {
    const secid = str(s.SECID);
    const board = str(s.BOARDID);
    if (!secid || !board) continue;
    const m = market.get(secid) ?? {};
    const prevClose = price(s.PREVPRICE);
    const lastTrade = price(m.LAST);
    const last = lastTrade ?? price(m.LCURRENTPRICE) ?? prevClose;

    let priceAt: Date | null = null;
    const sysDate = str(m.SYSTIME)?.slice(0, 10);
    if (lastTrade != null && sysDate && str(m.TIME)) priceAt = mskDate(`${sysDate} ${m.TIME}`);
    // Сегодня сделок не было: цена закрытия прошлого дня, время неизвестно —
    // ставим полночь этого дня, интерфейс покажет только дату.
    else if (str(s.PREVDATE)) priceAt = mskDate(`${s.PREVDATE} 00:00:00`);

    const reportedPct = finite(m.LASTTOPREVPRICE);
    const changePct =
      lastTrade != null && reportedPct != null
        ? reportedPct
        : last != null && prevClose
          ? ((last - prevClose) / prevClose) * 100
          : null;

    const lot = finite(s.LOTSIZE);
    let bid = price(m.BID);
    let offer = price(m.OFFER);
    // Перевёрнутый стакан (покупка дороже продажи) — мусор, лучшие цены не показываем
    if (bid != null && offer != null && bid > offer) bid = offer = null;
    out.push({
      secid,
      board,
      lotSize: lot != null && Number.isInteger(lot) && lot > 0 ? lot : null,
      isin: str(s.ISIN),
      last,
      prevClose,
      changePct,
      tradingStatus: str(m.TRADINGSTATUS),
      priceAt,
      bid,
      offer,
      bidDepthLots: count(m.BIDDEPTHT),
      offerDepthLots: count(m.OFFERDEPTHT),
      valueToday: amount(m.VALTODAY),
      capitalization: price(m.ISSUECAPITALIZATION),
      faceValue: price(s.FACEVALUE),
      accruedInt: amount(s.ACCRUEDINT),
      couponPercent: amount(s.COUPONPERCENT),
      matDate: dayStr(s.MATDATE),
    });
  }
  return out;
}

/** Текущие данные по списку бумаг одного режима торгов (один запрос). */
export async function fetchQuotes(board: string, secids: string[], market: IssMarket = "shares"): Promise<IssQuote[]> {
  if (secids.length === 0) return [];
  const url =
    `${marketUrl(market)}/boards/${board}/securities.json?iss.meta=off&iss.only=securities,marketdata` +
    `&securities=${secids.map(encodeURIComponent).join(",")}`;
  const quotes = parseQuotes(await issGet(url));
  return market === "bonds" ? quotes.map(bondQuoteToRub) : quotes;
}

export type IssInterval = "M10" | "H1" | "D1";
const ISS_INTERVAL: Record<IssInterval, number> = { M10: 10, H1: 60, D1: 24 };

export type IssCandle = {
  ts: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

/** Строка свечи → свеча или null, если в ней мусор. */
export function parseCandle(r: Record<string, unknown>): IssCandle | null {
  const ts = mskDate(r.begin);
  const open = price(r.open);
  const high = price(r.high);
  const low = price(r.low);
  const close = price(r.close);
  if (!ts || open == null || high == null || low == null || close == null || high < low) return null;
  const volume = finite(r.volume);
  return { ts, open, high, low, close, volume: volume != null && volume >= 0 ? volume : 0 };
}

/** Свечи с даты `from` (YYYY-MM-DD, МСК). ISS отдаёт до 500 строк — листаем через start. */
export async function fetchCandles(
  board: string,
  secid: string,
  interval: IssInterval,
  from: string,
  till?: string,
  market: IssMarket = "shares",
): Promise<{ candles: IssCandle[]; skipped: number }> {
  const candles: IssCandle[] = [];
  let skipped = 0;
  for (let start = 0, page = 0; page < MAX_CANDLE_PAGES; page++) {
    const url =
      `${marketUrl(market)}/boards/${board}/securities/${encodeURIComponent(secid)}/candles.json` +
      `?iss.meta=off&interval=${ISS_INTERVAL[interval]}&from=${from}${till ? `&till=${till}` : ""}&start=${start}`;
    const list = rows((await issGet(url)).candles);
    for (const r of list) {
      const c = parseCandle(r);
      if (c) candles.push(c);
      else skipped++;
    }
    if (list.length < 500) break;
    start += list.length;
  }
  return { candles, skipped };
}

/** Дневные свечи индекса (IMOEX) с даты `from` — для расчёта беты. */
export async function fetchIndexDailyCandles(secid: string, from: string) {
  const candles: IssCandle[] = [];
  for (let start = 0, page = 0; page < MAX_CANDLE_PAGES; page++) {
    const url =
      `${ISS}/engines/stock/markets/index/securities/${encodeURIComponent(secid)}/candles.json` +
      `?iss.meta=off&interval=24&from=${from}&start=${start}`;
    const list = rows((await issGet(url)).candles);
    for (const r of list) {
      const c = parseCandle(r);
      if (c) candles.push(c);
    }
    if (list.length < 500) break;
    start += list.length;
  }
  return candles;
}

/** Календарь торгов фондового рынка: дни недели + исключения (праздники, выходные без торгов). */
export function parseCalendar(json: Record<string, unknown>, fetchedAt: Date): MarketCalendar | null {
  const weekly: Record<string, boolean> = {};
  for (const r of rows(json.timetable)) {
    const wd = finite(r.week_day);
    const work = finite(r.is_work_day);
    if (wd != null && wd >= 1 && wd <= 7 && (work === 0 || work === 1)) weekly[String(wd)] = work === 1;
  }
  if (Object.keys(weekly).length !== 7) return null; // без полной недели календарю не доверяем

  const exceptions: Record<string, boolean> = {};
  for (const r of rows(json.dailytable)) {
    const date = str(r.date);
    const work = finite(r.is_work_day);
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && (work === 0 || work === 1)) exceptions[date] = work === 1;
  }
  return { weekly, exceptions, fetchedAt: fetchedAt.toISOString() };
}

export async function fetchCalendar(): Promise<MarketCalendar | null> {
  const json = await issGet(`${ISS}/engines/stock.json?iss.meta=off&iss.only=timetable,dailytable`);
  return parseCalendar(json, new Date());
}
