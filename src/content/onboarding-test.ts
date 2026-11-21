// Тест после приветствия (entryscreen_test_onboarding.pdf, блок 2).
// Две независимые характеристики: уровень знаний и стартовый маршрут.
// Это игровые ориентиры, не диагноз и не финансовая рекомендация.

export type Route = "CALM" | "FAST" | "DEEP";
export type KnowledgeLevel = "BEGINNER" | "INTERMEDIATE" | "ADVANCED";

/** Роль вопроса в расчёте. */
export type QuestionRole =
  | { kind: "route" } // голос за маршрут (option.route)
  | { kind: "level"; signal: "experience" | "practice" | "confidence" }; // балл 0–3 (option.score)

export type TestOption = { id: string; text: string; route?: Route; score?: number };

export type TestQuestion = {
  id: string;
  text: string;
  required: boolean;
  role: QuestionRole;
  options: TestOption[];
};

export const ONBOARDING_TEST_VERSION = 1;

export const onboardingQuestions: TestQuestion[] = [
  {
    id: "q1",
    text: "Что тебе интереснее всего попробовать?",
    required: false,
    role: { kind: "route" },
    options: [
      { id: "q1_a", text: "Разобраться, как устроены акции и биржа", route: "CALM" },
      { id: "q1_b", text: "Собрать собственный портфель", route: "FAST" },
      { id: "q1_c", text: "Проверять разные стратегии и сравнивать результаты", route: "DEEP" },
    ],
  },
  {
    id: "q2",
    text: "Какой у тебя уже был опыт?",
    required: true,
    role: { kind: "level", signal: "experience" },
    options: [
      { id: "q2_a", text: "Пока только слышал(а) об инвестициях", score: 0 },
      { id: "q2_b", text: "Смотрел(а) видео или читал(а) материалы", score: 1 },
      { id: "q2_c", text: "Пробовал(а) биржевой симулятор или учебные сделки", score: 2 },
      { id: "q2_d", text: "Разбирал(а) компании и самостоятельно сравнивал(а) активы", score: 3 },
    ],
  },
  {
    id: "q3",
    text: "Насколько уверенно ты ориентируешься в теме?",
    required: true,
    role: { kind: "level", signal: "confidence" },
    options: [
      { id: "q3_a", text: "Почти не знаком(а)", score: 0 },
      { id: "q3_b", text: "Понимаю базовые слова и идеи", score: 1 },
      { id: "q3_c", text: "Могу объяснить, как работают акции и портфель", score: 2 },
      { id: "q3_d", text: "Умею сравнивать компании и оценивать риски", score: 3 },
    ],
  },
  {
    id: "q4",
    text: "Представь, что цена купленной акции снизилась. Что тебе ближе?",
    required: false,
    role: { kind: "route" },
    // Без правильного ответа и без оценки «смелости»
    options: [
      { id: "q4_a", text: "Сначала разобраться, почему это произошло", route: "DEEP" },
      { id: "q4_b", text: "Подождать и посмотреть, как меняется ситуация", route: "CALM" },
      { id: "q4_c", text: "Пересмотреть план и решить, что делать дальше", route: "FAST" },
    ],
  },
  {
    id: "q5",
    text: "Как тебе удобнее разбираться в новой теме?",
    required: false,
    role: { kind: "route" },
    options: [
      { id: "q5_a", text: "Короткое объяснение, потом практика", route: "CALM" },
      { id: "q5_b", text: "Сразу попробовать и получать подсказки", route: "FAST" },
      { id: "q5_c", text: "Сравнить несколько примеров и выбрать подход", route: "DEEP" },
    ],
  },
  {
    id: "q6",
    text: "Что из этого ты уже делал(а)?",
    required: true,
    role: { kind: "level", signal: "practice" },
    options: [
      { id: "q6_a", text: "Пока ничего из перечисленного", score: 0 },
      { id: "q6_b", text: "Следил(а) за ценами акций или новостями компаний", score: 1 },
      { id: "q6_c", text: "Составлял(а) виртуальный портфель", score: 2 },
      { id: "q6_d", text: "Сравнивал(а) активы и объяснял(а) свой выбор", score: 3 },
    ],
  },
  {
    id: "q7",
    text: "Как ты предпочёл(ла) бы начать?",
    required: true,
    role: { kind: "route" },
    options: [
      { id: "q7_a", text: "С простого задания с подсказками", route: "CALM" },
      { id: "q7_b", text: "С выбора компании и самостоятельной пробы", route: "FAST" },
      { id: "q7_c", text: "С небольшой задачи на сравнение вариантов", route: "DEEP" },
    ],
  },
];

/** Вопрос «как начать» — решающий голос при равенстве. */
export const START_QUESTION_ID = "q7";

// ── Экран результата ──

export const routeResult: Record<Route, { title: string; text: string }> = {
  CALM: {
    title: "Спокойный старт",
    text: "Ты предпочитаешь сначала разобраться в ситуации, а потом принимать решения. Тебе важно понимать, во что ты вкладываешься и почему. Посмотрим, как изменится твой подход после первых сделок.",
  },
  FAST: {
    title: "Быстрый старт",
    text: "Ты любишь действовать и проверять идеи на практике. Не боишься пробовать разные варианты и учиться на своих решениях. Посмотрим, какие стратегии окажутся для тебя наиболее интересными.",
  },
  DEEP: {
    title: "Глубокое погружение",
    text: "Тебе интересно пробовать новое, изучать разные компании и сравнивать стратегии. Здесь ты сможешь проверить свои идеи на практике и найти подход, который нравится именно тебе.",
  },
};

export const levelResult: Record<KnowledgeLevel, { title: string; headline: string; text: string }> = {
  BEGINNER: {
    title: "Новичок",
    headline: "Ты только начинаешь знакомиться с инвестициями",
    text: "Это отличная точка для старта! Начнём с основ, разберёмся, как устроена биржа, и вместе совершим твою первую виртуальную сделку.",
  },
  INTERMEDIATE: {
    title: "Средний",
    headline: "Ты уже кое-что знаешь об инвестициях",
    text: "Похоже, основные понятия тебе знакомы. Теперь попробуем применить знания на практике, разобраться в компаниях и научиться принимать более обоснованные решения.",
  },
  ADVANCED: {
    title: "Продвинутый",
    headline: "Ты уже неплохо разбираешься в теме",
    text: "У тебя есть база, поэтому можно переходить к более интересным задачам. Попробуй собрать собственный портфель, сравнить стратегии и проверить свои решения на виртуальном рынке.",
  },
};
