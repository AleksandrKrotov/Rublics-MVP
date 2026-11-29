import { z } from "zod";
import { onboarding } from "@/config/economy";
import {
  LEVEL_QUESTIONS,
  STYLE_CAPS,
  STYLE_WEIGHTS,
  SURVEY_LEVELS,
  SURVEY_STYLES,
  TIEBREAK_QUESTIONS,
  surveyQuestions,
  type SurveyLevel,
  type SurveyStyle,
} from "@/content/onboarding-survey";

/** Ответы: по вопросу — индексы выбранных вариантов. */
export type SurveyPicks = number[][];

export type SurveyResult = {
  style: SurveyStyle;
  level: SurveyLevel;
  /** Суммы по стилям [С, И, Э] и баллы уровня — для журнала ответов. */
  totals: [number, number, number];
  levelPoints: number;
};

/** Входные данные: ровно по массиву на вопрос, размер ограничен. */
export const surveyPicksInput = z
  .array(z.array(z.number().int().min(0).max(15)).max(12))
  .length(surveyQuestions.length);

/**
 * Ответы корректны: каждый вопрос отвечен, варианты существуют и не повторяются;
 * одиночный выбор — один вариант; исключающий вариант — только сам по себе.
 */
export function validatePicks(picks: SurveyPicks): boolean {
  if (picks.length !== surveyQuestions.length) return false;
  return surveyQuestions.every((q, i) => {
    const p = picks[i];
    if (!p || p.length === 0) return false;
    if (new Set(p).size !== p.length) return false;
    if (p.some((k) => !Number.isInteger(k) || k < 0 || k >= q.options.length)) return false;
    if (!q.multi && p.length !== 1) return false;
    if (q.exclusive != null && p.includes(q.exclusive) && p.length > 1) return false;
    return true;
  });
}

/** Следующий выбор при нажатии на вариант k (как в прототипе). */
export function togglePick(questionIndex: number, current: number[], k: number): number[] {
  const q = surveyQuestions[questionIndex];
  if (!q.multi) return [k];
  if (current.includes(k)) return current.filter((v) => v !== k);
  if (q.exclusive === k) return [k];
  return current.filter((v) => v !== q.exclusive).concat([k]);
}

function styleSum(picks: SurveyPicks, qi: number): [number, number, number] {
  const t: [number, number, number] = [0, 0, 0];
  for (const k of picks[qi] ?? []) {
    const w = STYLE_WEIGHTS[qi]?.[k];
    if (w) for (let s = 0; s < 3; s++) t[s] += w[s];
  }
  const cap = STYLE_CAPS[qi];
  if (cap != null) for (let s = 0; s < 3; s++) t[s] = Math.min(t[s], cap);
  return t;
}

/** Подсчёт стиля и уровня — строго по коду прототипа «0.1 · Опрос после входа». */
export function scoreSurvey(picks: SurveyPicks): SurveyResult {
  const totals: [number, number, number] = [0, 0, 0];
  for (const qi of Object.keys(STYLE_WEIGHTS).map(Number)) {
    const part = styleSum(picks, qi);
    for (let s = 0; s < 3; s++) totals[s] += part[s];
  }
  // Ничья: ответ про цену, затем про интерес, дальше — порядок Стратег, Исследователь, Экспериментатор
  const first = styleSum(picks, TIEBREAK_QUESTIONS.first);
  const second = styleSum(picks, TIEBREAK_QUESTIONS.second);
  const tb = [0, 1, 2].map((s) => first[s] * 0.01 + second[s] * 0.001 - s * 0.0001);
  let best = 0;
  for (let s = 1; s < 3; s++) if (totals[s] + tb[s] > totals[best] + tb[best]) best = s;

  const one = (qi: number) => picks[qi]?.[0] ?? 0;
  const exp = picks[LEVEL_QUESTIONS.experience]?.length ? Math.max(...picks[LEVEL_QUESTIONS.experience]) : 0;
  const levelPoints = one(LEVEL_QUESTIONS.self) + one(LEVEL_QUESTIONS.confidence) + exp;
  const cfg = onboarding.surveyLevel;
  let lvl = levelPoints >= cfg.advancedFrom ? 2 : levelPoints >= cfg.intermediateFrom ? 1 : 0;
  if (lvl === 2 && one(LEVEL_QUESTIONS.confidence) < cfg.advancedMinConfidence) lvl = 1;

  return { style: SURVEY_STYLES[best], level: SURVEY_LEVELS[lvl], totals, levelPoints };
}
