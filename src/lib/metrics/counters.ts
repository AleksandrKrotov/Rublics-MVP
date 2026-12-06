import { z } from "zod";
import { metrics } from "@/config/economy";
import { dayKeyToDbDate, mskDayKey } from "@/lib/market/time";

/**
 * Анонимные счётчики по дням (docs/metrics.md): только число за день по Москве.
 * Ни IP, ни cookie, ни идентификаторов не пишем и не читаем.
 */
export const COUNTER_EVENTS = ["start_open", "login_open"] as const;
export type CounterEvent = (typeof COUNTER_EVENTS)[number];
export const counterEventSchema = z.object({ event: z.enum(COUNTER_EVENTS) }).strict();

type RawDb = { $executeRaw: (query: TemplateStringsArray, ...values: unknown[]) => Promise<number> };

export async function bumpCounter(db: RawDb, event: CounterEvent, now = new Date()) {
  const day = dayKeyToDbDate(mskDayKey(now));
  await db.$executeRaw`
    INSERT INTO anonymous_daily_counters (day, event, count) VALUES (${day}, ${event}, 1)
    ON CONFLICT (day, event) DO UPDATE SET count = anonymous_daily_counters.count + 1
    WHERE anonymous_daily_counters.count < ${metrics.counterDailyCap}`;
}
