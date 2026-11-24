import { describe, expect, it } from "vitest";
import { parseCalendar, parseCandle, parseQuotes, rows } from "@/lib/market/moex";

/** Ответ ISS securities+marketdata с подменой отдельных полей. */
function issResponse(sec: Record<string, unknown> = {}, md: Record<string, unknown> = {}) {
  const s = { SECID: "SBER", BOARDID: "TQBR", PREVPRICE: 287.74, LOTSIZE: 1, ISIN: "RU0009029540", PREVDATE: "2026-11-20", ...sec };
  const m = {
    SECID: "SBER",
    LAST: 288.19,
    LCURRENTPRICE: 288.24,
    LASTTOPREVPRICE: 0.16,
    TRADINGSTATUS: "N",
    TIME: "18:59:56",
    SYSTIME: "2026-11-22 19:15:20",
    ...md,
  };
  return {
    securities: { columns: Object.keys(s), data: [Object.values(s)] },
    marketdata: { columns: Object.keys(m), data: [Object.values(m)] },
  };
}

describe("разбор котировок ISS", () => {
  it("нормальный ответ", () => {
    const [q] = parseQuotes(issResponse());
    expect(q.last).toBe(288.19);
    expect(q.prevClose).toBe(287.74);
    expect(q.changePct).toBe(0.16);
    expect(q.lotSize).toBe(1);
    expect(q.priceAt?.toISOString()).toBe("2026-11-22T15:59:56.000Z"); // 18:59:56 МСК
  });

  it("цена 0, отрицательная или не число — не считается ценой", () => {
    expect(parseQuotes(issResponse({}, { LAST: 0 }))[0].last).toBe(288.24); // берём LCURRENTPRICE
    expect(parseQuotes(issResponse({}, { LAST: -5, LCURRENTPRICE: null }))[0].last).toBe(287.74); // закрытие
    expect(parseQuotes(issResponse({ PREVPRICE: 0 }, { LAST: "abc", LCURRENTPRICE: 0 }))[0].last).toBeNull();
    expect(parseQuotes(issResponse({ PREVPRICE: null }, { LAST: null, LCURRENTPRICE: null }))[0].last).toBeNull();
  });

  it("без сделок сегодня — цена закрытия и только дата", () => {
    const [q] = parseQuotes(issResponse({}, { LAST: null, LCURRENTPRICE: null }));
    expect(q.last).toBe(287.74);
    expect(q.priceAt?.toISOString()).toBe("2026-11-19T21:00:00.000Z"); // 20.11 00:00 МСК
  });

  it("кривое время и кривой лот — null, а не Invalid Date / 0", () => {
    const [q] = parseQuotes(issResponse({ LOTSIZE: 0 }, { SYSTIME: "мусор" }));
    expect(q.lotSize).toBeNull();
    // Цена сегодняшней сделки, но время неизвестно — честно null, а не «закрытие прошлого дня»
    expect(q.last).toBe(288.19);
    expect(q.priceAt).toBeNull();
    expect(parseQuotes(issResponse({ LOTSIZE: 1.5 }))[0].lotSize).toBeNull();
  });

  it("мусор вместо таблиц — пустой результат, а не исключение", () => {
    expect(parseQuotes({})).toEqual([]);
    expect(parseQuotes({ securities: "ой", marketdata: null })).toEqual([]);
    expect(parseQuotes({ securities: { columns: ["SECID"], data: [[null]] } })).toEqual([]);
    expect(rows({ columns: "x", data: [] })).toEqual([]);
  });
});

describe("разбор свечей ISS", () => {
  const ok = { begin: "2026-11-20 10:00:00", open: 290, high: 291, low: 289, close: 290.5, volume: 1000 };

  it("нормальная свеча", () => {
    expect(parseCandle(ok)).toMatchObject({ open: 290, close: 290.5, volume: 1000 });
  });

  it("битые свечи отбрасываются", () => {
    expect(parseCandle({ ...ok, open: null })).toBeNull();
    expect(parseCandle({ ...ok, close: 0 })).toBeNull();
    expect(parseCandle({ ...ok, high: 288 })).toBeNull(); // high < low
    expect(parseCandle({ ...ok, begin: "вчера" })).toBeNull();
    expect(parseCandle({ ...ok, low: Number.NaN })).toBeNull();
  });

  it("кривой объём — 0, свеча остаётся", () => {
    expect(parseCandle({ ...ok, volume: -1 })?.volume).toBe(0);
  });
});

describe("разбор календаря ISS", () => {
  const timetable = {
    columns: ["week_day", "is_work_day", "start_time", "stop_time"],
    data: [1, 2, 3, 4, 5, 6, 7].map((d) => [d, 1, "06:20:00", "23:59:59"]),
  };
  const dailytable = {
    columns: ["date", "is_work_day", "start_time", "stop_time"],
    data: [
      ["2026-08-15", 0, "06:00:00", "23:59:59"],
      ["кривая дата", 0, null, null],
    ],
  };

  it("неделя и исключения", () => {
    const c = parseCalendar({ timetable, dailytable }, new Date("2026-11-23T00:00:00Z"));
    expect(c?.weekly["6"]).toBe(true);
    expect(c?.exceptions).toEqual({ "2026-08-15": false });
  });

  it("неполная неделя — календарю не доверяем", () => {
    const partial = { ...timetable, data: timetable.data.slice(0, 5) };
    expect(parseCalendar({ timetable: partial, dailytable }, new Date())).toBeNull();
    expect(parseCalendar({}, new Date())).toBeNull();
  });
});

describe("разбор мини-стакана и торгов за день", () => {
  const book = { BID: 285.59, OFFER: 285.6, BIDDEPTHT: 4690389, OFFERDEPTHT: 6064613, VALTODAY: 5707754508, ISSUECAPITALIZATION: 6164368870880 };

  it("лучшие цены, объёмы заявок, оборот и капитализация", () => {
    const [q] = parseQuotes(issResponse({}, book));
    expect(q).toMatchObject({
      bid: 285.59,
      offer: 285.6,
      bidDepthLots: 4690389,
      offerDepthLots: 6064613,
      valueToday: 5707754508,
      capitalization: 6164368870880,
    });
  });

  it("вне торгов (null) — пусто, а не ноль", () => {
    const [q] = parseQuotes(issResponse({}, { BID: null, OFFER: null, BIDDEPTHT: null, OFFERDEPTHT: null }));
    expect([q.bid, q.offer, q.bidDepthLots, q.offerDepthLots]).toEqual([null, null, null, null]);
  });

  it("мусор отбрасывается: перевёрнутый стакан, дробные и отрицательные лоты, капитализация 0", () => {
    const [q] = parseQuotes(
      issResponse({}, { ...book, BID: 300, OFFER: 290, BIDDEPTHT: -1, OFFERDEPTHT: 1.5, VALTODAY: "x", ISSUECAPITALIZATION: 0 }),
    );
    expect([q.bid, q.offer]).toEqual([null, null]);
    expect([q.bidDepthLots, q.offerDepthLots, q.valueToday, q.capitalization]).toEqual([null, null, null, null]);
  });
});
