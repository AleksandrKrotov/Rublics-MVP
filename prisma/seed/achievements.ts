import type {
  AchievementCategory,
  AchievementRarity,
} from "../../src/generated/prisma/enums";

// Итоговый каталог: 27 достижений. Награда — по редкости из src/config/economy.ts.
export type AchievementSeed = {
  code: string;
  title: string;
  description: string;
  category: AchievementCategory;
  rarity: AchievementRarity;
  target?: number;
};

export const achievements: AchievementSeed[] = [
  // ── LEARNING ──
  { code: "first_step", title: "Первый шаг", description: "Сдай первый тест", category: "LEARNING", rarity: "BRONZE" },
  { code: "excellent", title: "Отличник", description: "Сдай тест на 5/5 с первой попытки", category: "LEARNING", rarity: "BRONZE" },
  { code: "mistakes_fixed", title: "Работа над ошибками", description: "Пересдай проваленный тест на 5/5", category: "LEARNING", rarity: "BRONZE" },
  { code: "clean_streak", title: "Чистая серия", description: "5 тестов подряд на 5/5 с первой попытки", category: "LEARNING", rarity: "SILVER", target: 5 },
  { code: "graduate", title: "Выпускник", description: "Сдай первый экзамен блока", category: "LEARNING", rarity: "SILVER" },
  { code: "bookworm", title: "Книжный червь", description: "Прочитай 25 уроков", category: "LEARNING", rarity: "GOLD", target: 25 },
  { code: "academic", title: "Академик", description: "Сдай все блоки обучения", category: "LEARNING", rarity: "LEGEND" },
  { code: "time_machine", title: "Машина времени", description: "Пройди первый челлендж", category: "LEARNING", rarity: "BRONZE" },
  { code: "future_sight", title: "Взгляд в будущее", description: "5 челленджей подряд с лучшим решением", category: "LEARNING", rarity: "GOLD", target: 5 },
  { code: "antiscam", title: "Антискам", description: "Распознай мошенничество в 3 челленджах", category: "LEARNING", rarity: "LEGEND", target: 3 },
  { code: "quick_shot", title: "Скорострел", description: "15 верных ответов за одну викторину", category: "LEARNING", rarity: "SILVER", target: 15 },
  { code: "quiz_storm", title: "Гроза викторин", description: "25 верных ответов за одну викторину", category: "LEARNING", rarity: "GOLD", target: 25 },
  { code: "chart_reader", title: "Читаю графики как книгу", description: "50 верных ответов на вопросы про графики", category: "LEARNING", rarity: "SILVER", target: 50 },
  // Мемы: в уведомлении кнопка «Разобрать ошибку» ведёт на урок (relatedLessonId — после появления контента)
  { code: "what_test", title: "Тест? Какой тест?", description: "0 из 5 в тесте", category: "LEARNING", rarity: "MEME" },
  { code: "groundhog_day", title: "День сурка", description: "3 челленджа подряд с худшим решением", category: "LEARNING", rarity: "MEME", target: 3 },

  // ── MARKET ──
  { code: "first_trade", title: "Первая сделка", description: "Соверши первую покупку", category: "MARKET", rarity: "BRONZE" },
  { code: "first_bond", title: "Ваша первая облигация", description: "Купи первую облигацию", category: "MARKET", rarity: "BRONZE" },
  { code: "state_creditor", title: "Кредитор государства", description: "Купи первую ОФЗ", category: "MARKET", rarity: "BRONZE" },
  { code: "insurance", title: "Страховка", description: "Поставь первый стоп-лосс", category: "MARKET", rarity: "SILVER" },
  { code: "not_one_basket", title: "Не в одной корзине", description: "5+ бумаг из 3+ отраслей в портфеле", category: "MARKET", rarity: "SILVER", target: 5 },
  { code: "patient", title: "Терпеливый", description: "Держи бумагу 30 дней без продажи", category: "MARKET", rarity: "GOLD", target: 30 },
  { code: "strategist", title: "Стратег", description: "Портфель не уходит в минус 90 дней подряд", category: "MARKET", rarity: "SILVER", target: 90 },

  // ── HABITS ──
  { code: "week_in", title: "Неделя в деле", description: "Серия 7 дней", category: "HABITS", rarity: "SILVER", target: 7 },
  { code: "month_on_exchange", title: "Месяц на бирже", description: "Серия 30 дней", category: "HABITS", rarity: "GOLD", target: 30 },
  { code: "returned", title: "Вернулся", description: "Сдай тест после перерыва в 7+ дней", category: "HABITS", rarity: "BRONZE" },

  // ── RATING ──
  { code: "first_league", title: "Первая лига", description: "Войди в рейтинг", category: "RATING", rarity: "BRONZE" },

  // ── SOCIAL ──
  { code: "no_fun_alone", title: "Без друзей скучно", description: "Добавь первого друга", category: "SOCIAL", rarity: "BRONZE" },
];
