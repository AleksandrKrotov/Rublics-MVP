import { expect, request as playwrightRequest, test } from "@playwright/test";
import { apiPlayer, BASE, sql } from "./helpers";

// Метрики продукта (docs/metrics.md): анонимные счётчики старта и входа, активный день игрока.

const today = () => sql(`SELECT (now() AT TIME ZONE 'Europe/Moscow')::date`)[0];
const counter = (event: string) =>
  Number(sql(`SELECT coalesce((SELECT count FROM anonymous_daily_counters WHERE day = '${today()}' AND event = '${event}'), 0)`)[0]);

test("старт и вход: +1 к анонимному счётчику дня, без cookie", async ({ page }) => {
  const start = counter("start_open");
  const hit = page.waitForRequest((r) => r.url().endsWith("/api/metrics/hit"));
  await page.goto("/start");
  const req = await hit;
  expect(req.headers()["cookie"]).toBeUndefined();
  await expect.poll(() => counter("start_open")).toBeGreaterThan(start);

  const login = counter("login_open");
  await page.goto("/login");
  await expect.poll(() => counter("login_open")).toBeGreaterThan(login);
});

test("счётчик: чужой Origin — 403, неизвестное событие и мусор — 422", async () => {
  const api = await playwrightRequest.newContext({ baseURL: BASE, extraHTTPHeaders: { Origin: BASE } });
  expect((await api.post("/api/metrics/hit", { data: { event: "start_open" }, headers: { Origin: "https://evil.ru" } })).status()).toBe(403);
  expect((await api.post("/api/metrics/hit", { data: { event: "purchase" } })).status()).toBe(422);
  expect((await api.post("/api/metrics/hit", { data: { event: "start_open", userId: "x" } })).status()).toBe(422);
  expect((await api.post("/api/metrics/hit", { data: "x".repeat(500) })).status()).toBe(422);
  expect((await api.post("/api/metrics/hit", { data: { event: "login_open" } })).status()).toBe(204);
  await api.dispose();
});

test("активный день игрока — одна запись за день, сколько бы экранов он ни открыл", async ({ browser }) => {
  const player = await apiPlayer(browser, "active-day");
  const page = await player.context.newPage();
  for (const path of ["/", "/market", "/learn"]) await page.goto(path);
  const rows = () =>
    Number(sql(`SELECT count(*) FROM player_active_days d JOIN users u ON u.id = d."userId" WHERE u.email = '${player.email}' AND d.day = '${today()}'`)[0]);
  await expect.poll(rows).toBe(1);
  await player.context.close();
});
