"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { SURVEY_VERSION } from "@/content/onboarding-survey";
import { parseInput } from "@/lib/action-input";
import { db } from "@/lib/db";
import { scoreSurvey, surveyPicksInput, validatePicks } from "@/lib/onboarding/survey";
import { requireConsentedPlayer } from "@/lib/player";
import { safeNextPath, stepWithNext } from "@/lib/safe-redirect";
import { surveyResultHref, MY_ROUTE_HREF } from "@/lib/onboarding/links";

const common = {
  // Ссылка, открытая до входа: после шагов входа вернёмся на неё
  next: z.string().max(2048).nullish(),
  // Повторное прохождение из «Мой маршрут»
  again: z.boolean().optional(),
};
const submitInput = z.object({ picks: surveyPicksInput, ...common });
const skipInput = z.object(common);

/** Сохраняет ответы опроса; стиль и уровень считает сервер. Награды за опрос нет. */
export async function submitSurvey(raw: z.input<typeof submitInput>) {
  const { user } = await requireConsentedPlayer();
  const parsed = parseInput(submitInput, raw);
  if (!parsed.ok) return parsed;
  const { picks, next, again } = parsed.data;
  if (!validatePicks(picks)) return { ok: false as const, error: "Ответь на все вопросы." };

  const result = scoreSurvey(picks);
  const now = new Date();
  await db.$transaction([
    db.profile.update({
      where: { userId: user.id },
      data: {
        surveyStyle: result.style,
        knowledgeLevel: result.level,
        surveyDoneAt: now,
        onboardingAnswers: { version: SURVEY_VERSION, picks, result },
      },
    }),
    // Шаг входа закрывается один раз; повтор из «Мой маршрут» дату не трогает
    db.profile.updateMany({ where: { userId: user.id, onboardingDoneAt: null }, data: { onboardingDoneAt: now } }),
  ]);
  redirect(surveyResultHref({ next, again }));
}

/** «Пропустить»: шаг входа закрыт, результата нет — его можно получить позже в «Мой маршрут». */
export async function skipSurvey(raw: z.input<typeof skipInput>) {
  const { user, profile } = await requireConsentedPlayer();
  const parsed = parseInput(skipInput, raw);
  if (!parsed.ok) return parsed;
  const { next, again } = parsed.data;
  if (again) redirect(MY_ROUTE_HREF);

  await db.profile.updateMany({ where: { userId: user.id, onboardingDoneAt: null }, data: { onboardingDoneAt: new Date() } });
  redirect(profile.baseLook ? safeNextPath(next ?? null) : stepWithNext("/character", next));
}
