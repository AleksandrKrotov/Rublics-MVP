import { expect, type Page } from "@playwright/test";
import { surveyQuestions } from "../../src/content/onboarding-survey";

/** Ответы из макетов (формат прототипа: вопросы через «;», варианты через «,»). */
export const STRATEGIST_BEGINNER = "0;0;0;0;0;0;0"; // «0.2»
export const EXPLORER_INTERMEDIATE = "1;2,6;2;1,3;1;1;2"; // «0.2.1»
export const EXPERIMENTER_ADVANCED = "3;9;1;2,3;3;2;1"; // «0.2.2»

/** Проходит опрос через интерфейс: выбирает варианты по тексту и жмёт «Продолжить» / «Узнать результат». */
export async function answerSurvey(page: Page, picks: string) {
  const groups = picks.split(";").map((g) => g.split(",").map(Number));
  for (const [i, group] of groups.entries()) {
    const q = surveyQuestions[i];
    await expect(page.getByTestId("survey-counter")).toHaveText(`Вопрос ${i + 1} из ${surveyQuestions.length}`);
    for (const k of group) {
      const option = page.getByRole("button", { name: q.options[k] });
      await option.click();
      await expect(option).toHaveAttribute("aria-pressed", "true");
    }
    await page.getByRole("button", { name: i === groups.length - 1 ? "Узнать результат" : "Продолжить" }).click();
  }
}
