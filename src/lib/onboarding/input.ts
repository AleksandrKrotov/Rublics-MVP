import { z } from "zod";
import { onboardingQuestions } from "@/content/onboarding-test";

/** Входные данные saveOnboarding. Размер ответов ограничен до разбора: не больше, чем вопросов. */
export const onboardingInput = z.object({
  answers: z
    .record(z.string().max(16), z.string().max(32).nullable())
    .refine((a) => Object.keys(a).length <= onboardingQuestions.length, "Слишком много ответов"),
  // Игрок может вручную поменять рассчитанные значения на экране результата
  chosenLevel: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]),
  chosenRoute: z.enum(["CALM", "FAST", "DEEP"]),
  // Ссылка, открытая до входа: после теста вернёмся на неё
  next: z.string().max(2048).nullish(),
});
