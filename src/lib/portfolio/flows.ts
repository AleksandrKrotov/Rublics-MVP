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
