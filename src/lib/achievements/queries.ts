// Достижения для экранов: «Прогресс» (8.1), вкладка профиля (13.1), карточка (13.5), витрина (13).
import "server-only";
import type { AchievementCategory, AchievementRarity } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { setShowcase } from "@/lib/achievements/showcase";

export { showcaseOf } from "@/lib/achievements/showcase";

export type AchievementItem = {
  code: string;
  title: string;
  description: string;
  category: AchievementCategory;
  rarity: AchievementRarity;
  hidden: boolean;
  target: number | null;
  progress: number;
  /** ISO-время получения; null — ещё не получено. */
  unlockedAt: string | null;
  showcaseSlot: number | null;
  /** Доля игроков с этим достижением, %. */
  sharePct: number;
  /** Мем «Тест? Какой тест?»: урок теста, где 0 верных, — кнопка «Разобрать ошибки». */
  reviewHref: string | null;
};

/** Доля в процентах: 0 — никто, меньше 1 — «меньше 1%» на экране (возвращаем 0.5). */
export function sharePercent(have: number, players: number) {
  if (players <= 0 || have <= 0) return 0;
  const pct = (have / players) * 100;
  return pct < 1 ? 0.5 : Math.round(pct);
}

/** Все включённые достижения с состоянием игрока, по порядку каталога. */
export async function getAchievements(userId: string): Promise<AchievementItem[]> {
  const [catalog, mine, counts, players, zeroTest] = await Promise.all([
    db.achievement.findMany({ where: { enabled: true }, orderBy: { order: "asc" } }),
    db.userAchievement.findMany({ where: { userId } }),
    db.userAchievement.groupBy({ by: ["achievementId"], where: { unlockedAt: { not: null } }, _count: { _all: true } }),
    db.user.count({ where: { kind: "PLAYER", profile: { onboardingDoneAt: { not: null } } } }),
    db.testAttempt.findFirst({
      where: { userId, kind: "TEST", correct: 0, finishedAt: { not: null }, lessonId: { not: null } },
      orderBy: { finishedAt: "asc" },
      select: { lessonId: true },
    }),
  ]);
  const own = new Map(mine.map((m) => [m.achievementId, m]));
  const have = new Map(counts.map((c) => [c.achievementId, c._count._all]));
  const lesson = zeroTest?.lessonId ? await db.lesson.findUnique({ where: { id: zeroTest.lessonId }, select: { slug: true } }) : null;
  return catalog.map((a) => {
    const m = own.get(a.id);
    return {
      code: a.code,
      title: a.title,
      description: a.description,
      category: a.category,
      rarity: a.rarity,
      hidden: a.hidden,
      target: a.target,
      progress: m?.progress ?? 0,
      unlockedAt: m?.unlockedAt?.toISOString() ?? null,
      showcaseSlot: m?.unlockedAt ? (m.showcaseSlot ?? null) : null,
      sharePct: sharePercent(have.get(a.id) ?? 0, players),
      reviewHref: a.code === "what_test" && lesson ? `/learn/lesson/${lesson.slug}` : null,
    };
  });
}

/** Поставить полученное достижение в слот витрины (slot = null — убрать). */
export function setShowcaseSlot(userId: string, code: string, slot: number | null) {
  return setShowcase(db, userId, code, slot);
}

/** Баланс монет для шапки Главной и профиля. */
export async function getCoins(userId: string) {
  const w = await db.wallet.findUnique({ where: { userId }, select: { coins: true } });
  return w?.coins ?? 0;
}
