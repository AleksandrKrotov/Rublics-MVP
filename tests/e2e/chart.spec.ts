import { expect, test } from "@playwright/test";
import { apiPlayer, sql } from "./helpers";

// Хвост графика берётся из текущей цены (Quote), а не только из последней свечи.
test("последняя точка графика совпадает с текущей ценой", async ({ browser }) => {
  const player = await apiPlayer(browser, "chart");
  const [backup] = sql(
    `select q.last || '|' || coalesce(q."priceAt"::text, '') from quotes q join instruments i on i.id = q."instrumentId" where i.secid = 'SBER'`,
  );
  const [last, priceAt] = backup.split("|");
  try {
    // Цена, которой точно нет в свечах, — со временем «сейчас»
    sql(`update quotes set last = 123.45, "priceAt" = now()
         where "instrumentId" = (select id from instruments where secid = 'SBER')`);
    for (const tf of ["day", "week", "month", "year"]) {
      const res = await player.request.get(`/api/market/SBER/bars?tf=${tf}`);
      expect(res.status(), tf).toBe(200);
      expect(res.headers()["cache-control"], tf).toContain("no-store");
      const { points } = (await res.json()) as { points: { t: number; c: number }[] };
      expect(points.length, tf).toBeGreaterThan(1);
      expect(points.at(-1)?.c, tf).toBe(123.45);
    }
  } finally {
    sql(`update quotes set last = ${last}, "priceAt" = ${priceAt ? `'${priceAt}'` : "null"}
         where "instrumentId" = (select id from instruments where secid = 'SBER')`);
    await player.context.close();
  }
});
