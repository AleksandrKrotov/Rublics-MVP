import { onboarding } from "@/config/economy";
import {
  onboardingQuestions,
  START_QUESTION_ID,
  type KnowledgeLevel,
  type Route,
} from "@/content/onboarding-test";

/** questionId → optionId (пропущенный вопрос — отсутствует или null). */
export type Answers = Record<string, string | null | undefined>;

const LEVELS: KnowledgeLevel[] = ["BEGINNER", "INTERMEDIATE", "ADVANCED"];
const ROUTES: Route[] = ["CALM", "FAST", "DEEP"];

function optionOf(questionId: string, answers: Answers) {
  const q = onboardingQuestions.find((x) => x.id === questionId);
  const optionId = answers[questionId];
  return q?.options.find((o) => o.id === optionId);
}

/** Проверка: все ответы — существующие варианты, обязательные вопросы отвечены. */
export function validateAnswers(answers: Answers): boolean {
  for (const q of onboardingQuestions) {
    const id = answers[q.id];
    if (id == null) {
      if (q.required) return false;
      continue;
    }
    if (!q.options.some((o) => o.id === id)) return false;
  }
  return Object.keys(answers).every((k) => onboardingQuestions.some((q) => q.id === k));
}

/**
 * Уровень знаний. Прежде всего опыт (вопросы 2 и 6), затем уверенность (3).
 * Два ограничения сверху: взвешенный балл и «согласие» ответов —
 * уровень даётся, только если минимум два ответа не ниже него и хотя бы один из них про опыт.
 */
export function computeLevel(answers: Answers): KnowledgeLevel {
  const { weights, intermediateFrom, advancedFrom, minAgreeingAnswers } = onboarding.levelScoring;
  const signals = { experience: 0, practice: 0, confidence: 0 };

  for (const q of onboardingQuestions) {
    if (q.role.kind !== "level") continue;
    signals[q.role.signal] = optionOf(q.id, answers)?.score ?? 0;
  }

  const weighted =
    signals.experience * weights.experience +
    signals.practice * weights.practice +
    signals.confidence * weights.confidence;
  const byScore = weighted >= advancedFrom ? 2 : weighted >= intermediateFrom ? 1 : 0;

  const values = [signals.experience, signals.practice, signals.confidence];
  const agrees = (min: number) =>
    values.filter((v) => v >= min).length >= minAgreeingAnswers &&
    (signals.experience >= min || signals.practice >= min);
  const byAgreement = agrees(2) ? 2 : agrees(1) ? 1 : 0;

  return LEVELS[Math.min(byScore, byAgreement)];
}

/** Маршрут: голоса вопросов 1, 4, 5, 7; у вопроса 7 вес больше. Ничья — по вопросу 7. */
export function computeRoute(answers: Answers): Route {
  const { defaultWeight, startQuestionWeight } = onboarding.routeVoting;
  const votes: Record<Route, number> = { CALM: 0, FAST: 0, DEEP: 0 };

  for (const q of onboardingQuestions) {
    if (q.role.kind !== "route") continue;
    const route = optionOf(q.id, answers)?.route;
    if (!route) continue;
    votes[route] += q.id === START_QUESTION_ID ? startQuestionWeight : defaultWeight;
  }

  const max = Math.max(...Object.values(votes));
  const leaders = ROUTES.filter((r) => votes[r] === max);
  if (leaders.length === 1) return leaders[0];

  const startRoute = optionOf(START_QUESTION_ID, answers)?.route;
  if (startRoute && leaders.includes(startRoute)) return startRoute;
  // Мягкий вариант по умолчанию — не подталкиваем к активности
  return leaders.includes("CALM") ? "CALM" : leaders[0];
}
