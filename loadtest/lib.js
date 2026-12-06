// Общая часть сценариев k6 (loadtest/README.md): игроки из tokens.json, путь игрока, метрики по типам запросов.
// Ходим только в наше приложение: MOEX ISS тест не трогает (цены и свечи отдаёт наша БД).
import http from "k6/http";
import { check, group, sleep } from "k6";
import { Counter, Trend } from "k6/metrics";
import { SharedArray } from "k6/data";
import exec from "k6/execution";

const tokens = JSON.parse(open("./tokens.json"));
const users = new SharedArray("users", () => tokens.users);

export const BASE_URL = (__ENV.BASE_URL || tokens.baseUrl || "https://staging.rublics.com").replace(/\/$/, "");
const COOKIE_NAME = tokens.cookieName;
// Бумаги для сделок (лот у всех по карману со стартовыми 100 000) и урок, открытый с первого дня
const SECIDS = (__ENV.SECIDS || "SBER,GAZP,MOEX,T,X5").split(",");
const LESSON = __ENV.LESSON || "money-and-inflation";
const TRADE = __ENV.TRADE !== "0";

// Время ответа по типам запросов (мс)
export const pageDuration = new Trend("page_duration", true);
export const apiDuration = new Trend("api_portfolio_duration", true);
export const ordersDuration = new Trend("orders_duration", true);
// Заявки, отклонённые штатно: биржа закрыта, данные задерживаются, цена изменилась (409) — не ошибка сервера
export const ordersRejected = new Counter("orders_rejected_409");
export const ordersFilled = new Counter("orders_filled");

const OK_PAGE = http.expectedStatuses(200);
const OK_ORDER = http.expectedStatuses(200, 201, 409);

function pause() {
  sleep(2 + Math.random() * 3); // 2–5 с, как живой игрок
}

function player() {
  if (users.length === 0) exec.test.abort("tokens.json пуст: запустите scripts/loadtest-seed.ts");
  return users[(exec.vu.idInTest - 1) % users.length];
}

function headers(user, extra) {
  return Object.assign({ Cookie: `${COOKIE_NAME}=${user.cookie}`, "User-Agent": "k6-loadtest" }, extra || {});
}

function page(user, path, name) {
  // Без редиректов: 307 на /login или /welcome — значит, сессия не принята, это ошибка
  const res = http.get(`${BASE_URL}${path}`, {
    headers: headers(user, { Accept: "text/html" }),
    redirects: 0,
    responseCallback: OK_PAGE,
    tags: { type: "page", name },
  });
  pageDuration.add(res.timings.duration, { name });
  check(res, { [`${name}: 200`]: (r) => r.status === 200 });
  return res;
}

function api(user, path, name) {
  const res = http.get(`${BASE_URL}${path}`, {
    headers: headers(user, { Accept: "application/json" }),
    redirects: 0,
    responseCallback: OK_PAGE,
    tags: { type: "api", name },
  });
  apiDuration.add(res.timings.duration, { name });
  check(res, { [`${name}: 200`]: (r) => r.status === 200 });
  return res;
}

function order(user, secid, side) {
  const res = http.post(
    `${BASE_URL}/api/orders`,
    JSON.stringify({ secid, side, lots: 1, clientOrderId: crypto.randomUUID() }),
    {
      // Origin обязателен: API проверяет, что запрос со своего сайта
      headers: headers(user, { "Content-Type": "application/json", Origin: BASE_URL }),
      redirects: 0,
      responseCallback: OK_ORDER,
      tags: { type: "order", name: `order ${side}` },
    },
  );
  ordersDuration.add(res.timings.duration, { side });
  if (res.status === 409) ordersRejected.add(1, { side });
  else if (res.status === 200 || res.status === 201) ordersFilled.add(1, { side });
  check(res, { [`order ${side}: 2xx или 409`]: (r) => r.status === 200 || r.status === 201 || r.status === 409 });
  return res;
}

/** Путь игрока: Главная → Портфель → Каталог и бумага → урок → покупка и продажа лота → профиль. */
export function journey() {
  const user = player();
  const secid = SECIDS[Math.floor(Math.random() * SECIDS.length)];

  group("Главная", () => {
    page(user, "/", "home");
    api(user, "/api/achievements/notifications", "notifications");
  });
  pause();

  group("Портфель", () => {
    page(user, "/market", "portfolio");
  });
  pause();

  group("Бумага", () => {
    page(user, "/market/catalog", "catalog");
    pause();
    page(user, `/market/${secid}`, "security");
    api(user, `/api/market/${secid}/bars?tf=day`, "bars");
  });
  pause();

  group("Урок", () => {
    page(user, "/learn", "learn");
    pause();
    page(user, `/learn/lesson/${LESSON}`, "lesson");
  });
  pause();

  if (TRADE) {
    group("Сделка", () => {
      const buy = order(user, secid, "BUY");
      pause();
      // Продаём только купленное: при закрытой бирже (409) продавать нечего
      if (buy.status === 200 || buy.status === 201) order(user, secid, "SELL");
    });
    pause();
  }

  group("Профиль", () => {
    page(user, "/profile", "profile");
  });
  pause();
}

/** Проверка перед стартом: файл с игроками на месте и первая сессия принимается. */
export function preflight(maxVus) {
  if (users.length < maxVus) {
    console.warn(`В tokens.json ${users.length} игроков, а VU до ${maxVus}: игроки будут общими у нескольких VU.`);
  }
  const res = http.get(`${BASE_URL}/market`, { headers: headers(users[0]), redirects: 0, tags: { type: "preflight" } });
  if (res.status !== 200) {
    exec.test.abort(`Сессия не принята: GET /market → ${res.status}. Пересоздайте tokens.json (seed) и проверьте BASE_URL.`);
  }
}
