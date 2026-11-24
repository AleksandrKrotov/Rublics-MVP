import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth as authConfig } from "@/config/economy";
import { jsonError } from "@/lib/api";
import { db } from "@/lib/db";
import { initNewUser } from "@/lib/registration";
import { getUserOrNull, requireUser } from "@/lib/session";

type ConsentFields = {
  ageConfirmedAt: Date | null;
  consentVersion: string | null;
};

/** Что нужно подтвердить: возраст — один раз, согласие — при регистрации и смене версии текста. */
export function consentNeeds(p: ConsentFields) {
  const needAge = !p.ageConfirmedAt;
  const needConsent = p.consentVersion !== authConfig.consentVersion;
  return { needAge, needConsent, any: needAge || needConsent };
}

const PROFILE_SELECT = {
  ageConfirmedAt: true,
  consentVersion: true,
  consentAcceptedAt: true,
  onboardingDoneAt: true,
} as const;

/**
 * Профиль игрока; если его нет (упал хук регистрации) — создаём стартовое состояние заново.
 * initNewUser идемпотентен: недостающее досоздаётся, существующее не трогается.
 * Кешируется на запрос.
 */
export const ensurePlayer = cache(async (userId: string) => {
  const profile = await db.profile.findUnique({ where: { userId }, select: PROFILE_SELECT });
  const portfolio = await db.portfolio.findUnique({ where: { userId }, select: { id: true } });
  if (profile && portfolio) return profile;

  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { publicId: true } });
  try {
    await initNewUser(userId, user.publicId);
  } catch (e) {
    // Два запроса восстанавливали профиль одновременно: второй упёрся в уникальность —
    // значит, первый уже всё создал. Повторяем один раз (портфель создастся, если его ещё нет).
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    await initNewUser(userId, user.publicId);
  }
  return db.profile.findUniqueOrThrow({ where: { userId }, select: PROFILE_SELECT });
});

export type EntryStep = "/welcome" | "/onboarding" | null;

/** Куда отправить игрока до основных разделов: согласие → тест → (null) можно в приложение. */
export async function pendingEntryStep(userId: string): Promise<EntryStep> {
  const profile = await ensurePlayer(userId);
  if (consentNeeds(profile).any) return "/welcome";
  if (!profile.onboardingDoneAt) return "/onboarding";
  return null;
}

/** Вошёл и есть профиль (для /welcome и согласия). */
export async function requirePlayer() {
  const user = await requireUser();
  const profile = await ensurePlayer(user.id);
  return { user, profile };
}

/** Вошёл и дал согласие (для теста онбординга). Без согласия — на /welcome. */
export async function requireConsentedPlayer() {
  const { user, profile } = await requirePlayer();
  if (consentNeeds(profile).any) redirect("/welcome");
  return { user, profile };
}

/**
 * Вошёл, дал согласие и прошёл тест — для всех страниц и действий игры
 * (сделки, избранное, ник, портфель…). Иначе — на нужный шаг.
 */
export async function requireReadyPlayer() {
  const user = await requireUser();
  const step = await pendingEntryStep(user.id);
  if (step) redirect(step);
  return user;
}

/** То же для route handler: пользователь или готовый ответ 401/403. */
export async function readyPlayerOrResponse(): Promise<
  { user: NonNullable<Awaited<ReturnType<typeof getUserOrNull>>>; response?: never } | { user?: never; response: Response }
> {
  const user = await getUserOrNull();
  if (!user) return { response: jsonError(401, "UNAUTHORIZED", "Нужно войти.") };
  const step = await pendingEntryStep(user.id);
  if (step === "/welcome") {
    return { response: jsonError(403, "CONSENT_REQUIRED", "Сначала подтверди согласие на /welcome.") };
  }
  if (step === "/onboarding") {
    return { response: jsonError(403, "ONBOARDING_REQUIRED", "Сначала пройди короткий тест.") };
  }
  return { user };
}
