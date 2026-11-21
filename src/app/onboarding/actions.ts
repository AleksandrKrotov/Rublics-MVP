"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { ONBOARDING_TEST_VERSION } from "@/content/onboarding-test";
import { db } from "@/lib/db";
import { computeLevel, computeRoute, validateAnswers } from "@/lib/onboarding/scoring";
import { requireUser } from "@/lib/session";

const input = z.object({
  answers: z.record(z.string(), z.string().nullable()),
  // Игрок может вручную поменять рассчитанные значения на экране результата
  chosenLevel: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]),
  chosenRoute: z.enum(["CALM", "FAST", "DEEP"]),
});

export async function saveOnboarding(raw: z.input<typeof input>) {
  const user = await requireUser();
  const { answers, chosenLevel, chosenRoute } = input.parse(raw);
  if (!validateAnswers(answers)) {
    return { ok: false as const, error: "Ответь на обязательные вопросы." };
  }

  // Рассчитываем на сервере заново — клиенту не доверяем; сохраняем и расчёт, и выбор.
  const computed = { level: computeLevel(answers), route: computeRoute(answers) };

  await db.profile.update({
    where: { userId: user.id },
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
  redirect("/");
}
