// Удаление демо-игроков старше demo.playerTtlHours (worker-demo раз в demo.cleanupMinutes).
// Без `server-only`: вызывают worker и route handler «Начать заново».
import { demo } from "@/config/economy";
import type { Db } from "@/lib/db-client";
import { assertDemoMode } from "@/lib/demo/guard";
import { DEMO_EMAIL_DOMAIN } from "@/lib/demo/seed-player";

const HOUR = 60 * 60 * 1000;

/** Все демо-игроки — по почте @demo.invalid (так же создаёт seed-player.ts). */
export const DEMO_USERS = { email: { startsWith: "demo-", endsWith: `@${DEMO_EMAIL_DOMAIN}` } };

/** Удаляет демо-игроков, созданных раньше чем demo.playerTtlHours назад, со всеми данными (каскад от users). */
export async function purgeExpiredDemoPlayers(db: Db, now = new Date()): Promise<number> {
  assertDemoMode();
  const before = new Date(now.getTime() - demo.playerTtlHours * HOUR);
  const { count } = await db.user.deleteMany({ where: { ...DEMO_USERS, createdAt: { lt: before } } });
  return count;
}

/** Удаляет одного демо-игрока сразу («Начать заново»). Не демо-игрока не трогает. */
export async function deleteDemoPlayer(db: Db, userId: string): Promise<boolean> {
  assertDemoMode();
  const { count } = await db.user.deleteMany({ where: { ...DEMO_USERS, id: userId } });
  return count > 0;
}
