// Фоновый worker (сервис `worker` в compose.yml): котировки MOEX ISS и ночной снимок портфелей.
// Один экземпляр на всё приложение. Запуск локально: pnpm worker

import { marketData, rating } from "@/config/economy";
import { createPrismaClient } from "@/lib/db-client";
import { syncMarket } from "@/lib/market/sync";
import { addDays, mskDayKey, mskTimeOfDay } from "@/lib/market/time";
import { createDailySnapshots } from "@/lib/portfolio/snapshot";

const db = createPrismaClient();
const [snapHour, snapMinute] = rating.snapshotTimeMsk.split(":").map(Number);

function log(...args: unknown[]) {
  console.log(`[worker ${new Date().toISOString()}]`, ...args);
}

/** Не запускать задачу, пока не закончилась предыдущая. */
function singleFlight(name: string, run: () => Promise<void>) {
  let busy = false;
  return async () => {
    if (busy) return;
    busy = true;
    try {
      await run();
    } catch (error) {
      log(`ошибка в «${name}»:`, error);
    } finally {
      busy = false;
    }
  };
}

const marketTick = singleFlight("котировки", () => syncMarket(db));

/** После 00:30 МСК — снимок за вчера для портфелей, у которых его ещё нет. */
const snapshotTick = singleFlight("снимок", async () => {
  const now = new Date();
  const { hours, minutes } = mskTimeOfDay(now);
  if (hours * 60 + minutes < snapHour * 60 + snapMinute) return;
  const day = addDays(mskDayKey(now), -1);
  const created = await createDailySnapshots(db, day);
  if (created > 0) log(`снимки портфелей за ${day}: ${created}`);
});

async function main() {
  log("старт");
  await marketTick();
  await snapshotTick();

  const timers = [
    setInterval(marketTick, marketData.syncIntervalMinutes * 60_000),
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

void main();
