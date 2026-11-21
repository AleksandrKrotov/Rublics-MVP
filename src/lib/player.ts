import "server-only";
import { auth as authConfig } from "@/config/economy";
import { db } from "@/lib/db";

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

/**
 * Куда отправить игрока до основных разделов:
 * согласие → тест после приветствия → (null) можно в приложение.
 */
export async function pendingEntryStep(userId: string): Promise<"/welcome" | "/onboarding" | null> {
  const profile = await db.profile.findUnique({
    where: { userId },
    select: { ageConfirmedAt: true, consentVersion: true, onboardingDoneAt: true },
  });
  if (!profile) return "/welcome";
  if (consentNeeds(profile).any) return "/welcome";
  if (!profile.onboardingDoneAt) return "/onboarding";
  return null;
}
