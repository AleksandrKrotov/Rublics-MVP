// Фоновый worker (сервис `worker` в compose.yml): котировки и календарь MOEX ISS, ночной снимок портфелей.
// Один экземпляр на всё приложение. Запуск локально: pnpm worker
//
// Надёжность:
//  - ISS недоступен / отвечает мусором — ошибка логируется, старые данные не трогаются и «стареют»;
//    сайт показывает «данные задерживаются», сделки закрываются (marketData.staleAfterMinutes);
//  - задачи не накладываются друг на друга (singleFlight), сбой одной не останавливает остальные;
//  - перезапуск в любой момент безопасен: снимки идемпотентны, пропущенные дни догоняются по порядку.

import { marketData, rating } from "@/config/economy";
import { createPrismaClient } from "@/lib/db-client";
import { syncCalendar, syncMarket } from "@/lib/market/sync";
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

const marketTick = singleFlight("котировки", () => syncMarket(db));
const calendarTick = singleFlight("календарь", () => syncCalendar(db));

/**
 * Снимки портфелей: после 00:30 МСК — за вчера. Если worker не работал,
 * догоняем пропущенные дни по порядку (от старых к новым), чтобы доходность дня
 * считалась от предыдущего снимка.
 */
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
});

async function main() {
  log("старт");
  await calendarTick();
  await marketTick();
  await snapshotTick();

  const timers = [
    setInterval(marketTick, marketData.syncIntervalMinutes * 60_000),
    // Часто проверяем, качаем редко (см. syncCalendar): сбой при старте не оставит без календаря на 6 часов
    setInterval(calendarTick, marketData.syncIntervalMinutes * 60_000),
    setInterval(snapshotTick, 60_000),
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
