// Клиент MOEX ISS (iss.moex.com): бесплатные данные с задержкой 15 минут.
// Вызывается только с сервера (worker); браузер к Мосбирже не ходит.

import { marketData } from "@/config/economy";
import { parseMsk } from "@/lib/market/time";

const ISS = "https://iss.moex.com/iss";
const SHARES = `${ISS}/engines/stock/markets/shares`;

type IssTable = { columns: string[]; data: unknown[][] };

async function issGet(url: string): Promise<Record<string, IssTable>> {
  const res = await fetch(url, {
    headers: { "User-Agent": "rublics-mvp" },
    signal: AbortSignal.timeout(marketData.requestTimeoutSeconds * 1000),
  });
  if (!res.ok) throw new Error(`ISS ${res.status} ${url}`);
  return res.json();
}

function rows(table: IssTable | undefined): Record<string, unknown>[] {
  if (!table) return [];
  return table.data.map((r) => Object.fromEntries(table.columns.map((c, i) => [c, r[i]])));
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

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
};

/** Текущие данные по списку бумаг одного режима торгов (один запрос). */
export async function fetchQuotes(board: string, secids: string[]): Promise<IssQuote[]> {
  if (secids.length === 0) return [];
  const url =
    `${SHARES}/boards/${board}/securities.json?iss.meta=off&iss.only=securities,marketdata` +
    `&securities=${secids.map(encodeURIComponent).join(",")}`;
  const json = await issGet(url);
  const market = new Map(rows(json.marketdata).map((r) => [r.SECID as string, r]));

  return rows(json.securities).map((s) => {
    const m = market.get(s.SECID as string) ?? {};
    const prevClose = num(s.PREVPRICE);
    const last = num(m.LAST) ?? num(m.LCURRENTPRICE) ?? prevClose;
    const traded = num(m.LAST) != null;

    let priceAt: Date | null = null;
    const sysDate = str(m.SYSTIME)?.slice(0, 10);
    if (traded && sysDate && str(m.TIME)) priceAt = parseMsk(`${sysDate} ${m.TIME}`);
    // Сегодня сделок не было: цена закрытия прошлого дня, время неизвестно —
    // ставим полночь этого дня, интерфейс покажет только дату.
    else if (str(s.PREVDATE)) priceAt = parseMsk(`${s.PREVDATE} 00:00:00`);

    const changePct =
      traded && num(m.LASTTOPREVPRICE) != null
        ? num(m.LASTTOPREVPRICE)
        : last != null && prevClose
          ? ((last - prevClose) / prevClose) * 100
          : null;

    return {
      secid: s.SECID as string,
      board: s.BOARDID as string,
      lotSize: num(s.LOTSIZE),
      isin: str(s.ISIN),
      last,
      prevClose,
      changePct,
      tradingStatus: str(m.TRADINGSTATUS),
      priceAt,
    };
  });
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

/** Свечи с даты `from` (YYYY-MM-DD, МСК). ISS отдаёт до 500 строк — листаем через start. */
export async function fetchCandles(
  board: string,
  secid: string,
  interval: IssInterval,
  from: string,
): Promise<IssCandle[]> {
  const out: IssCandle[] = [];
  for (let start = 0; ; ) {
    const url =
      `${SHARES}/boards/${board}/securities/${encodeURIComponent(secid)}/candles.json` +
      `?iss.meta=off&interval=${ISS_INTERVAL[interval]}&from=${from}&start=${start}`;
    const page = rows((await issGet(url)).candles);
    for (const r of page) {
      out.push({
        ts: parseMsk(r.begin as string),
        open: r.open as number,
        high: r.high as number,
        low: r.low as number,
        close: r.close as number,
        volume: num(r.volume) ?? 0,
      });
    }
    if (page.length < 500) break;
    start += page.length;
  }
  return out;
}
