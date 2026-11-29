import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { auth, housing } from "../../src/config/economy";
import { LOGIN_CONSENT } from "../../src/lib/login-consent";

const ROOT = path.resolve(__dirname, "../..");
export const BASE = process.env.E2E_BASE_URL ?? "http://localhost";

function compose(args: string[]): string {
  return execFileSync("docker", ["compose", ...args], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/** SQL в контейнере базы; возвращает строки результата. */
export function sql(query: string): string[] {
  return compose(["exec", "-T", "db", "psql", "-U", "rublics", "-d", "rublics", "-tAc", query])
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

const esc = (s: string) => s.replace(/'/g, "''");

/** Переключатель «биржа открыта/закрыта» (работает только с E2E_TEST_HOOKS=true на localhost). null — по расписанию. */
export function setMarketOpen(open: boolean | null) {
  if (open === null) {
    sql(`delete from app_state where key = 'e2e_market_override'`);
    return;
  }
  sql(
    `insert into app_state (key, value, "updatedAt") values ('e2e_market_override', '{"open": ${open}}', now())
     on conflict (key) do update set value = excluded.value, "updatedAt" = now()`,
  );
}

export function uniqueEmail(tag: string) {
  return `e2e-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e4)}@rublics.test`;
}

/** Код входа из логов app (LOG_LOGIN_CODES=true). Ждёт появления до 15 секунд. */
export async function loginCode(email: string): Promise<string> {
  const re = new RegExp(`Код входа для ${email.replace(/[.+]/g, "\\$&")}: (\\d{6})`, "g");
  for (let i = 0; i < 30; i++) {
    const logs = compose(["logs", "app", "--no-log-prefix", "--since", "5m"]);
    const codes = [...logs.matchAll(re)].map((m) => m[1]);
    if (codes.length) return codes.at(-1)!;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Нет кода входа для ${email} в логах app`);
}

/** Две галочки документов (вход и /welcome). */
export async function checkLegalConsent(page: Page) {
  await page.getByRole("checkbox", { name: "Принимаю Пользовательское соглашение и Политику конфиденциальности" }).click();
  await page.getByRole("checkbox", { name: "Даю согласие на обработку персональных данных" }).click();
}

/** Все три обязательные галочки экрана входа: документы и «Мне исполнилось 14 лет». */
export async function checkLoginConsent(page: Page) {
  await checkLegalConsent(page);
  await page.getByRole("checkbox", { name: "Мне исполнилось 14 лет" }).click();
}

/** Тело запроса кода, как у формы входа: почта и три галочки (без них сервер код не отправит). */
export const otpBody = (email: string) => ({ email, type: "sign-in", ...LOGIN_CONSENT });

/** Вход через интерфейс: почта и галочки → код из логов. goto: false — экран входа уже открыт. */
export async function loginViaUi(page: Page, email: string, { goto = true }: { goto?: boolean } = {}) {
  if (goto) await page.goto("/login");
  await page.getByLabel("Электронная почта").fill(email);
  await checkLoginConsent(page);
  await page.getByRole("button", { name: "Получить код" }).click();
  await expect(page.getByText("Введи код из письма")).toBeVisible();
  const code = await loginCode(email);
  await page.getByRole("textbox", { name: "Код из письма" }).fill(code);
}

/** Образ персонажа по умолчанию для готовых игроков (src/content/character.ts). */
export const DEFAULT_LOOK = '{"skin":"beige","hair":"brown","top":"gray"}';

/** Короткий случайный хвост для уникальных ников (ник уникален без учёта регистра). */
export const nickSuffix = () => String(Math.floor(Math.random() * 900_000) + 100_000);

/**
 * Готовый игрок для API-проверок: вход по коду через API, согласие, персонаж и шаг опроса отмечены в БД.
 * onboarding: false — шаг опроса не закрыт (новый игрок); true — как старый игрок или пропустивший опрос.
 * Запросы идут из браузерного контекста — те же cookie и правила, что у настоящего клиента.
 */
export async function apiPlayer(
  browser: Browser,
  tag: string,
  {
    consent = true,
    character = true,
    onboarding = true,
    housingMove = false,
  }: { consent?: boolean; character?: boolean; onboarding?: boolean; housingMove?: boolean } = {},
) {
  // Устройство проекта (Pixel 7 / iPhone 17 Pro Max): экраны проверяются на ширине телефона
  const device = test.info().project.use;
  const context = await browser.newContext({ ...device, baseURL: BASE, extraHTTPHeaders: { Origin: BASE } });
  const request = context.request;
  const email = uniqueEmail(tag);
  // Лимит Better Auth по IP (auth.ipRateLimit) — настоящая защита; весь прогон идёт с одного IP,
  // поэтому при 429 ждём окно и повторяем, а не ослабляем лимит
  let send = await request.post("/api/auth/email-otp/send-verification-otp", { data: otpBody(email) });
  for (let i = 0; send.status() === 429 && i < 3; i++) {
    // Лимит отправки кодов на IP за час (auth.otpSendLimits) — весь прогон идёт с одного адреса,
    // а почта у каждого игрока своя: сбрасываем только счётчики IP и повторяем сразу
    if ((await send.json().catch(() => null))?.code === "SEND_LIMIT") {
      sql(`delete from otp_send_counters where key like 'ip:%'`);
      send = await request.post("/api/auth/email-otp/send-verification-otp", { data: otpBody(email) });
      continue;
    }
    const wait = Number(send.headers()["x-retry-after"] ?? send.headers()["retry-after"] ?? 30);
    await new Promise((r) => setTimeout(r, (Math.min(Math.max(wait, 1), 65) + 1) * 1000));
    send = await request.post("/api/auth/email-otp/send-verification-otp", { data: otpBody(email) });
  }
  expect(send.ok(), `код входа: ${send.status()}`).toBeTruthy();
  const signIn = await request.post("/api/auth/sign-in/email-otp", { data: { email, otp: await loginCode(email) } });
  expect(signIn.ok()).toBeTruthy();
  if (consent) {
    sql(
      `update profiles set "ageConfirmedAt" = now(), "consentAcceptedAt" = now(),
         "consentVersion" = '${esc(auth.consentVersion)}'
       where "userId" = (select id from users where email = '${esc(email)}')`,
    );
  }
  if (character) {
    sql(`update profiles set "baseLook" = '${DEFAULT_LOOK}' where "userId" = (select id from users where email = '${esc(email)}')`);
  }
  if (onboarding) {
    sql(`update profiles set "onboardingDoneAt" = now() where "userId" = (select id from users where email = '${esc(email)}')`);
  }
  if (!housingMove) {
    // Окно «Новое жильё» (на весь экран) не мешает сценариям, где уровень растёт попутно;
    // жильё на экране всё равно по уровню. Проверка переезда — apiPlayer(..., { housingMove: true }).
    sql(`update profiles set "housingStage" = ${housing.stages.length} where "userId" = (select id from users where email = '${esc(email)}')`);
  }
  return { context, request, email };
}

export type CapturedAction = { url: string; headers: Record<string, string>; body: string };

/**
 * Перехватывает запрос server action, который страница отправит после trigger(),
 * и НЕ пропускает его на сервер. Нужен, чтобы потом проиграть действие «в обход интерфейса».
 */
export async function captureAction(page: Page, trigger: () => Promise<void>): Promise<CapturedAction> {
  let captured: CapturedAction | null = null;
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (req.method() === "POST" && req.headers()["next-action"] && !captured) {
      captured = { url: req.url(), headers: req.headers(), body: req.postData() ?? "" };
      await route.abort();
    } else {
      await route.continue();
    }
  });
  await trigger();
  await expect.poll(() => captured !== null).toBe(true);
  await page.unroute("**/*");
  return captured!;
}

/** Повторяет перехваченный server action с другим телом (аргументами) от имени request. */
export function callAction(request: APIRequestContext, action: CapturedAction, args: unknown[]) {
  const pass = ["next-action", "next-router-state-tree", "content-type", "accept"];
  const headers = Object.fromEntries(Object.entries(action.headers).filter(([k]) => pass.includes(k)));
  return request.post(action.url, { headers: { ...headers, Origin: BASE }, data: JSON.stringify(args) });
}

export function userIdOf(email: string): string {
  return sql(`select id from users where email = '${esc(email)}'`)[0];
}

export function cashOf(email: string): string {
  return sql(`select p.cash from portfolios p join users u on u.id = p."userId" where u.email = '${esc(email)}'`)[0];
}

/** Рублики «в заявках» (резерв под отложенные покупки). */
export function reservedOf(email: string): string {
  return sql(`select p.reserved from portfolios p join users u on u.id = p."userId" where u.email = '${esc(email)}'`)[0];
}

export function ledgerSumOf(email: string): string {
  return sql(
    `select coalesce(sum(l.amount), 0) from ledger_entries l join users u on u.id = l."userId"
     where u.email = '${esc(email)}' and l.currency = 'RUBLIK'`,
  )[0];
}

export function positionOf(email: string, secid: string): number {
  const r = sql(
    `select coalesce(sum(p.quantity), 0) from positions p
       join portfolios pf on pf.id = p."portfolioId" join users u on u.id = pf."userId"
       join instruments i on i.id = p."instrumentId"
     where u.email = '${esc(email)}' and i.secid = '${esc(secid)}'`,
  );
  return Number(r[0] ?? 0);
}

export function quoteOf(secid: string): { last: string; lotSize: number } {
  const [row] = sql(
    `select q.last || '|' || i."lotSize" from quotes q join instruments i on i.id = q."instrumentId" where i.secid = '${esc(secid)}'`,
  );
  const [last, lot] = row.split("|");
  return { last, lotSize: Number(lot) };
}

export function order(request: APIRequestContext, body: Record<string, unknown>) {
  return request.post("/api/orders", { data: { clientOrderId: randomUUID(), ...body } });
}

export { randomUUID };
