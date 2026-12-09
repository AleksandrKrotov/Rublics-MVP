// Фоновый worker (сервис `worker` в compose.yml): котировки и календарь MOEX ISS, бета к индексу, ночной снимок портфелей,
// исполнение и истечение отложенных заявок, расписание и начисление выплат по облигациям, ночной пересчёт метрик продукта.
// Один экземпляр на всё приложение. Запуск локально: pnpm worker
//
// worker-demo (DEMO_MODE=1, база rublics_demo): те же котировки, заявки, выплаты и снимки — в базе демо;
// без метрик, очистки данных входа и удаления аккаунтов, зато раз в demo.cleanupMinutes удаляет старых демо-игроков.
//
// Надёжность:
//  - ISS недоступен / отвечает мусором — ошибка логируется, старые данные не трогаются и «стареют»;
//    сайт показывает «данные задерживаются», сделки закрываются (marketData.staleAfterMinutes);
//  - задачи не накладываются друг на друга (singleFlight), сбой одной не останавливает остальные;
//  - перезапуск в любой момент безопасен: снимки идемпотентны, пропущенные дни догоняются по порядку.

import { auth, bonds, demo, marketData, metrics, orders, profile, rating } from "@/config/economy";
import { checkAchievements, checkAllPlayers } from "@/lib/achievements/service";
import { purgeExpiredAccounts } from "@/lib/account/deletion";
import { cleanupAuthData } from "@/lib/auth-cleanup";
import { processPayouts } from "@/lib/bonds/payouts";
import { syncBondSchedules } from "@/lib/bonds/schedule";
import { executePendingOrders, expireOrders } from "@/lib/trading/orders";
import { createPrismaClient } from "@/lib/db-client";
import { purgeExpiredDemoPlayers } from "@/lib/demo/cleanup";
import { checkDemoMode } from "@/lib/demo/guard";
import { readCalendar } from "@/lib/market/calendar-store";
import { metricsDatabaseUrl, refreshMetrics } from "@/lib/metrics/refresh";
import { dueTasks } from "@/lib/market/refresh";
import { syncBars, syncBeta, syncCalendar, syncQuotes } from "@/lib/market/sync";
import { addDays, mskDayKey, mskTimeOfDay } from "@/lib/market/time";
import { createDailySnapshots } from "@/lib/portfolio/snapshot";

const db = createPrismaClient();
const [snapHour, snapMinute] = rating.snapshotTimeMsk.split(":").map(Number);

function log(...args: unknown[]) {
  console.log(`[worker ${new Date().toISOString()}]`, ...args);
}

/** Не запускать задачу, пока не закончилась предыдущая; ошибки — в лог, не наружу. */
function singleFlight(name: string, run: () => Promise<void>) {
  let busy = false;
  return async () => {
    if (busy) return;
    busy = true;
    try {
      await run();
    } catch (error) {
      log(`ошибка в «${name}»:`, error instanceof Error ? error.message : error);
    } finally {
      busy = false;
    }
  };
}

const quotesTask = singleFlight("цены", () => syncQuotes(db));
const barsTask = singleFlight("свечи", () => syncBars(db));
const lastRun: { quotes: Date | null; bars: Date | null } = { quotes: null, bars: null };
let lastOpen: boolean | null = null;

/**
 * Раз в минуту: что пора обновить. Во время торгов цены — каждую минуту, свечи — каждые 5;
 * вне торгов — всё раз в 15 минут (marketData.refresh). «Торги идут» — marketState, как для сделок.
 */
const marketTick = singleFlight("расписание обновлений", async () => {
  const now = new Date();
  const due = dueTasks(now, await readCalendar(db), lastRun);
  if (due.intervals.open !== lastOpen) {
    lastOpen = due.intervals.open;
    log(
      `${lastOpen ? "торги идут" : "торгов нет"}: цены раз в ${due.intervals.quotesMinutes} мин, свечи раз в ${due.intervals.barsMinutes} мин`,
    );
  }
  // Время запуска фиксируем сразу: при сбое ISS повтор — через интервал, а не каждую минуту
  if (due.quotes) {
    lastRun.quotes = now;
    void quotesTask();
  }
  if (due.bars) {
    lastRun.bars = now;
    void barsTask();
  }
});
const calendarTick = singleFlight("календарь", () => syncCalendar(db));
// Бета к индексу: проверяем раз в час, пересчёт — раз в сутки (marketData.beta.recalcHours)
const betaTick = singleFlight("бета", () => syncBeta(db));

/**
 * Отложенные заявки: истечение — всегда (резерв возвращается), исполнение — только во время торгов
 * (executePendingOrders сам проверяет расписание) по последней цене из БД.
 */
const ordersTick = singleFlight("заявки", async () => {
  const now = new Date();
  const expired = await expireOrders(db, now);
  const { filled, rejected, filledUserIds } = await executePendingOrders(db, now);
  if (expired || filled || rejected) log(`заявки: исполнено ${filled}, отклонено ${rejected}, истекло ${expired}`);
  // Исполненная заявка — тоже сделка: «Первая сделка», «Не в одной корзине»…
  for (const userId of filledUserIds) {
    await checkAchievements(db, userId).catch((e) => log("достижения после заявки:", e instanceof Error ? e.message : e));
  }
});

/** Облигации: расписание выплат из ISS (раз в bonds.scheduleRefreshHours), затем начисление наступивших выплат. */
const bondsTick = singleFlight("выплаты по облигациям", async () => {
  await syncBondSchedules(db, new Date(), log);
  const credited = await processPayouts(db, new Date());
  if (credited) log(`выплаты по облигациям: начислено ${credited}`);
});

/**
 * Снимки портфелей: после 00:30 МСК — за вчера. Если worker не работал,
 * догоняем пропущенные дни по порядку (от старых к новым), чтобы доходность дня
 * считалась от предыдущего снимка.
 */
let lastAchievementsDay: string | null = null;
const snapshotTick = singleFlight("снимки", async () => {
  const now = new Date();
  const { hours, minutes } = mskTimeOfDay(now);
  const today = mskDayKey(now);
  const afterSnapshotTime = hours * 60 + minutes >= snapHour * 60 + snapMinute;
  const lastDay = addDays(today, afterSnapshotTime ? -1 : -2);
  for (let i = marketData.snapshotCatchUpDays - 1; i >= 0; i--) {
    const day = addDays(lastDay, -i);
    const created = await createDailySnapshots(db, day);
    if (created > 0) log(`снимки портфелей за ${day}: ${created}`);
  }
  // Ночная проверка достижений — один раз за московский день, после снимков («Терпеливый», «Стратег» и всё,
  // что могло не выдаться сразу)
  if (afterSnapshotTime && lastAchievementsDay !== today) {
    lastAchievementsDay = today;
    const awarded = await checkAllPlayers(db, { now });
    if (awarded > 0) log(`достижения: выдано ${awarded}`);
  }
});

/**
 * Метрики продукта (docs/metrics.md): раз в московский день после metrics.refreshTimeMsk — пересчёт в базу metrics.
 * Без METRICS_DATABASE_URL (локально) — не считаем. Сбой — повтор на следующей минуте.
 */
const [metricsHour, metricsMinute] = metrics.refreshTimeMsk.split(":").map(Number);
let lastMetricsDay: string | null = null;
const metricsTick = singleFlight("метрики", async () => {
  const url = metricsDatabaseUrl();
  if (!url) return;
  const now = new Date();
  const { hours, minutes } = mskTimeOfDay(now);
  const today = mskDayKey(now);
  if (lastMetricsDay === today || hours * 60 + minutes < metricsHour * 60 + metricsMinute) return;
  const { players } = await refreshMetrics(db, url, now);
  lastMetricsDay = today;
  log(`метрики пересчитаны: игроков ${players}`);
});

/** Удаление аккаунтов, у которых истёк срок отмены (profile.accountDeletionGraceDays). */
const accountsTick = singleFlight("удаление аккаунтов", async () => {
  const deleted = await purgeExpiredAccounts(db);
  if (deleted > 0) log(`удалено аккаунтов: ${deleted}`);
});

/**
 * Минимизация данных входа (auth.retention): раз в московский день после cleanupTimeMsk — старые сессии
 * (IP, user agent), коды входа, паузы и счётчики отправки. Сбой — повтор на следующей минуте.
 */
const [cleanupHour, cleanupMinute] = auth.retention.cleanupTimeMsk.split(":").map(Number);
let lastCleanupDay: string | null = null;
const authCleanupTick = singleFlight("очистка данных входа", async () => {
  const now = new Date();
  const { hours, minutes } = mskTimeOfDay(now);
  const today = mskDayKey(now);
  if (lastCleanupDay === today || hours * 60 + minutes < cleanupHour * 60 + cleanupMinute) return;
  const r = await cleanupAuthData(db, now);
  lastCleanupDay = today;
  log(
    `очистка входа: сессий ${r.sessions}, кодов ${r.verifications}, пауз ${r.cooldowns}, счётчиков ${r.counters}`,
  );
});

/** worker-demo: демо-игроки старше demo.playerTtlHours — со всеми данными. */
const demoCleanupTick = singleFlight("удаление демо-игроков", async () => {
  const deleted = await purgeExpiredDemoPlayers(db);
  if (deleted > 0) log(`удалено демо-игроков: ${deleted}`);
});

const demoCheck = checkDemoMode();
const isDemo = demoCheck.enabled;

async function main() {
  if (demoCheck.enabled && !demoCheck.ok) {
    log(demoCheck.error);
    process.exit(1);
  }
  log(isDemo ? "старт (демо-стенд)" : "старт");
  await calendarTick();
  // Первый запуск: цены и свечи сразу, затем по расписанию
  lastRun.quotes = lastRun.bars = new Date();
  await Promise.all([quotesTask(), barsTask()]);
  await snapshotTick();
  await betaTick(); // после свечей: бета считается по дневным свечам из БД
  await bondsTick();
  await ordersTick();
  if (isDemo) {
    await demoCleanupTick();
  } else {
    await accountsTick();
    await metricsTick();
    await authCleanupTick();
  }

  const timers = [
    setInterval(marketTick, 60_000),
    // Часто проверяем, качаем редко (см. syncCalendar): сбой при старте не оставит без календаря на 6 часов
    setInterval(calendarTick, marketData.calendarCheckMinutes * 60_000),
    setInterval(snapshotTick, 60_000),
    setInterval(betaTick, 60 * 60_000),
    setInterval(ordersTick, orders.checkSeconds * 1000),
    setInterval(bondsTick, bonds.payoutCheckMinutes * 60_000),
    ...(isDemo
      ? [setInterval(demoCleanupTick, demo.cleanupMinutes * 60_000)]
      : [
          setInterval(accountsTick, profile.accountDeletionCheckMinutes * 60_000),
          setInterval(metricsTick, 60_000),
          setInterval(authCleanupTick, 60_000),
        ]),
  ];

  const stop = async (signal: string) => {
    log(`остановка (${signal})`);
    timers.forEach(clearInterval);
    await db.$disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}

// Необработанная ошибка не должна молча убивать процесс без следа в логе
process.on("unhandledRejection", (reason) => log("необработанная ошибка:", reason));

void main();
