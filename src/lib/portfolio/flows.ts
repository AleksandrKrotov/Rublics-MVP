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
