// Монеты (гардероб): только через журнал LedgerEntry (currency COIN) с ключом идемпотентности — grantRewards.
// Числа — coins в economy.ts. Достижения начисляют монеты сами (src/lib/achievements/service.ts),
// экзамен — в finishAttempt.
import { coins } from "@/config/economy";
import type { Db } from "@/lib/db-client";
import { grantRewards } from "@/lib/learning/rewards";

/** +монеты за создание персонажа — один раз за всё время (экран создания персонажа — следующая задача). */
export async function grantCharacterCoins(db: Db, userId: string) {
  const granted = await db.$transaction((tx) =>
    grantRewards(tx, userId, [
      { currency: "COIN", amount: coins.characterCreated, source: "START_BONUS", key: "character_created", refType: "character" },
    ]),
  );
  return { coins: granted.coins };
}
