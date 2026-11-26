import type { LedgerSource } from "@/generated/prisma/enums";

/**
 * Пополнения рубликов извне: не результат торговли.
 * В доходность (TWR) не входят — учитываются как externalFlows в DailySnapshot
 * и как «вложено» при расчёте дохода за всё время.
 */
export const EXTERNAL_RUBLIK_SOURCES: LedgerSource[] = [
  "START_CAPITAL",
  "EXAM",
  "LEVEL_REWARD",
  "MISTAKES_REVIEW",
  "ADJUSTMENT",
];

/**
 * Резерв под заявки на покупку: перекладывание внутри портфеля (свободные ↔ «в заявках»), не доход и не расход.
 * Стоимость портфеля, снимок и Аналитика эти записи не учитывают — резерв считается своими рубликами.
 */
export const RESERVE_RUBLIK_SOURCES: LedgerSource[] = ["ORDER_RESERVE", "ORDER_RELEASE"];

/** Как пополнение называется в «Операциях»: только игровые источники, без «банковских переводов». */
export const RUBLIK_SOURCE_LABELS: Partial<Record<LedgerSource, string>> = {
  START_CAPITAL: "Стартовый капитал",
  EXAM: "Награда за экзамен",
  LEVEL_REWARD: "Награда за уровень",
  MISTAKES_REVIEW: "Разбор ошибок",
  ADJUSTMENT: "Корректировка",
};

export function rublikSourceLabel(source: LedgerSource) {
  return RUBLIK_SOURCE_LABELS[source] ?? "Игровая награда";
}
