import type {
  AchievementCategory,
  AchievementRarity,
} from "../../src/generated/prisma/enums";
import { achievements as cfg } from "../../src/config/economy";

// Каталог: 27 достижений. Награда — монеты (coins.achievement) и XP (achievements.xp, временно) по редкости,
// условия — src/lib/achievements/rules.ts (по code). enabled: false — функция ещё не готова
// (челленджи, викторина, рейтинг, друзья): не показываем и не выдаём. hidden — «???» до получения.
export type AchievementSeed = {
  code: string;
  title: string;
  description: string;
  category: AchievementCategory;
  rarity: AchievementRarity;
  target?: number;
  enabled?: boolean;
  hidden?: boolean;
};

export const achievements: AchievementSeed[] = [
  // ── LEARNING ──
  { code: "first_step", title: "Первый шаг", description: "Сдай свой первый тест.", category: "LEARNING", rarity: "BRONZE" },
  { code: "excellent", title: "Отличник", description: "Ответь верно на все вопросы теста с первой попытки.", category: "LEARNING", rarity: "BRONZE" },
  { code: "mistakes_fixed", title: "Работа над ошибками", description: "Пересдай несданный тест без единой ошибки.", category: "LEARNING", rarity: "BRONZE" },
  { code: "clean_streak", title: "Чистая серия", description: `Сдай ${cfg.cleanStreakTests} тестов подряд без ошибок с первой попытки.`, category: "LEARNING", rarity: "SILVER", target: cfg.cleanStreakTests },
  { code: "graduate", title: "Выпускник", description: "Сдай первый финальный тест блока.", category: "LEARNING", rarity: "SILVER" },
  { code: "bookworm", title: "Книжный червь", description: "Прочитай все уроки курса.", category: "LEARNING", rarity: "GOLD" }, // target — число уроков, ставит seed
  { code: "academic", title: "Академик", description: "Сдай финальные тесты всех блоков обучения.", category: "LEARNING", rarity: "LEGEND" },
  { code: "time_machine", title: "Машина времени", description: "Пройди первый челлендж.", category: "LEARNING", rarity: "BRONZE", enabled: false },
  { code: "future_sight", title: "Взгляд в будущее", description: "5 челленджей подряд с лучшим решением.", category: "LEARNING", rarity: "GOLD", target: 5, enabled: false },
  { code: "antiscam", title: "Антискам", description: "Распознай мошенничество в 3 челленджах.", category: "LEARNING", rarity: "LEGEND", target: 3, enabled: false },
  { code: "quick_shot", title: "Скорострел", description: "15 верных ответов за одну викторину.", category: "LEARNING", rarity: "SILVER", target: 15, enabled: false },
  { code: "quiz_storm", title: "Гроза викторин", description: "25 верных ответов за одну викторину.", category: "LEARNING", rarity: "GOLD", target: 25, enabled: false },
  { code: "chart_reader", title: "Читаю графики как книгу", description: "50 верных ответов на вопросы про графики.", category: "LEARNING", rarity: "SILVER", target: 50, enabled: false },
  // Мемы: в карточке кнопка «Разобрать ошибки» — на урок теста, где 0 верных
  { code: "what_test", title: "Тест? Какой тест?", description: "Ни одного верного ответа в тесте. Бывает! Разбери ошибки — и в следующий раз получится.", category: "LEARNING", rarity: "MEME", hidden: true },
  { code: "groundhog_day", title: "День сурка", description: "3 челленджа подряд с худшим решением.", category: "LEARNING", rarity: "MEME", target: 3, enabled: false },

  // ── MARKET ──
  { code: "first_trade", title: "Первая сделка", description: "Соверши первую покупку на бирже.", category: "MARKET", rarity: "BRONZE" },
  { code: "first_bond", title: "Ваша первая облигация", description: "Купи первую облигацию.", category: "MARKET", rarity: "BRONZE" },
  { code: "state_creditor", title: "Кредитор государства", description: "Купи первую ОФЗ — облигацию, которую выпускает государство.", category: "MARKET", rarity: "BRONZE" },
  { code: "insurance", title: "Страховка", description: "Поставь первый стоп-лосс.", category: "MARKET", rarity: "SILVER" },
  { code: "not_one_basket", title: "Не в одной корзине", description: `Собери в портфеле ${cfg.diversified.instruments} и больше бумаг хотя бы из ${cfg.diversified.sectors} разных отраслей.`, category: "MARKET", rarity: "SILVER", target: cfg.diversified.instruments },
  { code: "patient", title: "Терпеливый", description: `Держи бумагу ${cfg.patientDays} дней, ничего из неё не продавая.`, category: "MARKET", rarity: "GOLD", target: cfg.patientDays },
  { code: "strategist", title: "Стратег", description: `Держи бумаги так, чтобы портфель не уходил в минус ${cfg.strategistDays} дней подряд.`, category: "MARKET", rarity: "SILVER", target: cfg.strategistDays },

  // ── HABITS ──
  { code: "week_in", title: "Неделя в деле", description: `Учись ${cfg.streakWeek} дней подряд.`, category: "HABITS", rarity: "SILVER", target: cfg.streakWeek },
  { code: "month_on_exchange", title: "Месяц на бирже", description: `Учись ${cfg.streakMonth} дней подряд.`, category: "HABITS", rarity: "GOLD", target: cfg.streakMonth },
  { code: "returned", title: "Вернулся", description: `Сдай тест после перерыва в ${cfg.returnedBreakDays} и больше дней.`, category: "HABITS", rarity: "BRONZE" },

  // ── RATING ──
  { code: "first_league", title: "Первая лига", description: "Войди в рейтинг.", category: "RATING", rarity: "BRONZE", enabled: false },

  // ── SOCIAL ──
  { code: "no_fun_alone", title: "Без друзей скучно", description: "Добавь первого друга.", category: "SOCIAL", rarity: "BRONZE", enabled: false },
];
