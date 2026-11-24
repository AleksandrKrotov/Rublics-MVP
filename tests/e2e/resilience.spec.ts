import { expect, test } from "@playwright/test";
import { apiPlayer, order, positionOf, setMarketOpen, sql } from "./helpers";

// Что видит игрок, когда данные биржи задерживаются или по бумаге нет цены.
// Сайт не падает, сделки честно отказывают, после теста всё возвращается как было.
test.describe.serial("сбои данных биржи", () => {
  test.beforeAll(() => setMarketOpen(true));
  test.afterAll(() => setMarketOpen(null));

  test("котировки давно не обновлялись: «данные задерживаются», сделки закрыты", async ({ browser }) => {
    const player = await apiPlayer(browser, "stale");
    const saved = sql(`select "instrumentId" || '|' || "syncedAt" from quotes`);
    try {
      sql(`update quotes set "syncedAt" = now() - interval '2 hours'`);
      const page = await player.context.newPage();
      await page.goto("/market/SBER");
      await expect(page.getByText("Данные биржи задерживаются").first()).toBeVisible();
      await expect(page.getByRole("link", { name: "Купить" })).toHaveCount(0);
      const res = await order(player.request, { secid: "SBER", side: "BUY", lots: 1 });
      expect(res.status()).toBe(409);
      expect((await res.json()).error.code).toBe("DATA_STALE");
      await page.goto("/market");
      await expect(page.getByText("Текущий баланс")).toBeVisible();
    } finally {
      for (const row of saved) {
        const [id, at] = row.split("|");
        sql(`update quotes set "syncedAt" = '${at}' where "instrumentId" = '${id}'`);
      }
      await player.context.close();
    }
  });

  test("по бумаге нет цены: «нет данных», сделка отказывает, портфель открывается", async ({ browser }) => {
    const player = await apiPlayer(browser, "noprice");
    expect((await order(player.request, { secid: "TATN", side: "BUY", lots: 1 })).status()).toBe(201);

    const [backup] = sql(`select row_to_json(q)::text from quotes q join instruments i on i.id = q."instrumentId" where i.secid = 'TATN'`);
    try {
      sql(`delete from quotes where "instrumentId" = (select id from instruments where secid = 'TATN')`);
      const page = await player.context.newPage();

      await page.goto("/market/TATN");
      await expect(page.getByText(/Нет данных с биржи/)).toBeVisible();
      const res = await order(player.request, { secid: "TATN", side: "SELL", lots: 1 });
      expect(res.status()).toBe(409);
      expect((await res.json()).error.code).toBe("NO_PRICE");
      expect(positionOf(player.email, "TATN")).toBe(1);

      // Портфель не падает: бумага оценивается по цене покупки с пометкой
      await page.goto("/market");
      await expect(page.getByText(/TATN · 1 шт · нет данных/)).toBeVisible();
      await page.goto("/market/catalog");
      await expect(page.getByText("нет данных").first()).toBeVisible();
      // Вкладки бумаги без цены тоже открываются
      for (const tab of ["book", "dividends", "events"]) {
        await page.goto(`/market/TATN/${tab}`);
        await expect(page.getByRole("heading", { name: "Татнефть" })).toBeVisible();
      }
    } finally {
      sql(`insert into quotes select * from json_populate_record(null::quotes, '${backup.replace(/'/g, "''")}')`);
      await player.context.close();
    }
  });
});
