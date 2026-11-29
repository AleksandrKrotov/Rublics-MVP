"use server";

import { redirect } from "next/navigation";
import type { z } from "zod";
import { ONBOARDING_TEST_VERSION } from "@/content/onboarding-test";
import { parseInput } from "@/lib/action-input";
import { db } from "@/lib/db";
import { onboardingInput } from "@/lib/onboarding/input";
import { computeLevel, computeRoute, validateAnswers } from "@/lib/onboarding/scoring";
import { requireCharacterPlayer } from "@/lib/player";
import { safeNextPath } from "@/lib/safe-redirect";

export async function saveOnboarding(raw: z.input<typeof onboardingInput>) {
  // Тест — только после согласия и только один раз (пересмотр профиля — отдельной функцией позже)
  const { user, profile } = await requireCharacterPlayer();
  if (profile.onboardingDoneAt) redirect("/");

  const parsed = parseInput(onboardingInput, raw);
  if (!parsed.ok) return parsed;
  const { answers, chosenLevel, chosenRoute, next } = parsed.data;
  if (!validateAnswers(answers)) {
    return { ok: false as const, error: "Ответь на обязательные вопросы." };
  }

  // Рассчитываем на сервере заново — клиенту не доверяем; сохраняем и расчёт, и выбор.
  const computed = { level: computeLevel(answers), route: computeRoute(answers) };

  // Условие onboardingDoneAt: null — второй параллельный запрос ничего не перезапишет
  await db.profile.updateMany({
    where: { userId: user.id, onboardingDoneAt: null },
    data: {
      knowledgeLevel: chosenLevel,
      startRoute: chosenRoute,
      onboardingAnswers: {
        version: ONBOARDING_TEST_VERSION,
        answers,
        computed,
        chosen: { level: chosenLevel, route: chosenRoute },
      },
      onboardingDoneAt: new Date(),
    },
  });
  redirect(safeNextPath(next ?? null));
}
