// Хранение календаря биржи в AppState (пишет worker, читают сайт и сделки).

import type { Db } from "@/lib/db-client";
import { checkTestHooks } from "@/lib/login-code-logging";
import { marketState, type MarketCalendar, type MarketState } from "@/lib/market/schedule";

export const CALENDAR_KEY = "moex_calendar";

function isCalendar(v: unknown): v is MarketCalendar {
  if (!v || typeof v !== "object") return false;
  const c = v as MarketCalendar;
  return (
    typeof c.weekly === "object" &&
    c.weekly !== null &&
    typeof c.exceptions === "object" &&
    c.exceptions !== null &&
    typeof c.fetchedAt === "string"
  );
}

export async function readCalendar(db: Pick<Db, "appState">): Promise<MarketCalendar | null> {
  const row = await db.appState.findUnique({ where: { key: CALENDAR_KEY } });
  return row && isCalendar(row.value) ? row.value : null;
}

export async function writeCalendar(db: Db, calendar: MarketCalendar) {
  await db.appState.upsert({
    where: { key: CALENDAR_KEY },
    create: { key: CALENDAR_KEY, value: calendar },
    update: { value: calendar },
  });
}

/** Тестовый переключатель (только с E2E_TEST_HOOKS=true, который разрешён лишь на localhost). */
export const TEST_MARKET_OVERRIDE_KEY = "e2e_market_override";

/** Состояние биржи сейчас (или на момент now). */
export async function getMarketState(db: Pick<Db, "appState">, now = new Date()): Promise<MarketState> {
  const hooks = checkTestHooks();
  if (hooks.enabled && hooks.ok) {
    const row = await db.appState.findUnique({ where: { key: TEST_MARKET_OVERRIDE_KEY } });
    const open = (row?.value as { open?: unknown } | undefined)?.open;
    if (typeof open === "boolean") {
      return {
        open,
        closesAt: open ? new Date(now.getTime() + 60 * 60_000) : null,
        opensAt: open ? null : new Date(now.getTime() + 60 * 60_000),
        calendarKnown: true,
      };
    }
  }
  return marketState(now, await readCalendar(db));
}
