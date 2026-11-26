/**
 * Экономика Рубликса — ЕДИНСТВЕННОЕ место, где живут числа.
 * В коде, схеме БД и контенте числа наград, порогов и цен не дублируются: только импорт отсюда.
 *
 * Три валюты:
 *  - рублики (RUBLIK) — только биржа; хранятся в Portfolio.cash;
 *  - XP — только уровень; хранится в Wallet.xp;
 *  - монеты (COIN) — только гардероб; хранятся в Wallet.coins.
 * Рублики за учёбу даются редко и крупно (экзамен блока, 10-й уровень, «Разбор ошибок»)
 * и НЕ входят в доходность рейтинга.
 *
 * Значения стартовые: подбираем по данным Сезона 0. Изменение = передеплой.
 */

// ───────────────────────────── Биржа ─────────────────────────────
export const market = {
  startCapital: 100_000,
  /** Комиссия симуляции с каждой операции (0,05%). */
  commissionRate: 0.0005,
  /** Задержка котировок MOEX ISS, минут. */
  quoteDelayMinutes: 15,
  /** Для первой миссии показываем ограниченный список компаний. */
  firstMissionInstruments: 5,
  /** Классы бумаг, доступные без уроков. Остальные открывает пройденный урок. */
  initiallyUnlocked: ["STOCK"] as const,
  /**
   * Рыночные заявки только во время торгов (по расписанию ниже).
   * Исключение — учебная покупка Миссии №1: исполняется и при закрытой бирже
   * по цене закрытия, с пометкой trainingNote (флаг передаёт только серверный код).
   */
  allowTradingWhenClosed: false,
  /** Максимум лотов в одной заявке (защита от опечаток). */
  maxLotsPerOrder: 100_000,
} as const;

// ───────────────────────────── Отложенные заявки ─────────────────────────────
// Лимитная — до конца календарного дня (МСК); стоп-заявки (SL, TP, SB) — orders.pendingDays.
// Исполнение — worker по последней цене ISS, только во время торгов.
export const orders = {
  /** Срок жизни стоп-заявок (стоп-лосс, тейк-профит, стоп на покупку), дней. */
  pendingDays: 30,
  /** Резерв под стоп на покупку: цена срабатывания + 5% (цена исполнения может оказаться выше). */
  stopBuyReserveBuffer: 0.05,
  /** Цена в заявке — не дальше этой доли от текущей (защита от опечаток: 0,5 = ±50%). */
  priceBand: 0.5,
  /** Сколько активных заявок может быть у игрока одновременно. */
  maxActive: 50,
  /** Как часто worker проверяет заявки (исполнение, истечение), секунд. */
  checkSeconds: 60,
} as const;

// ───────────────────────────── Облигации ─────────────────────────────
export const bonds = {
  /** Расписание выплат (купоны, амортизация, погашение) из ISS bondization — обновлять раз в N часов. */
  scheduleRefreshHours: 24,
  /** Как часто worker проверяет, не пора ли начислить выплаты, минут. */
  payoutCheckMinutes: 1,
  /** Сколько страниц bondization листать (по 100 строк) — защита от бесконечного листания. */
  maxSchedulePages: 10,
} as const;

// ───────────────────────────── Данные биржи (MOEX ISS) ─────────────────────────────
export const marketData = {
  /**
   * Как часто worker обновляет данные, минут. «Идут торги или нет» — по тому же расписанию,
   * что и сделки (marketState). Цены — таблица Quote, свечи — PriceBar.
   */
  refresh: {
    open: { quotesMinutes: 1, barsMinutes: 5 },
    closed: { quotesMinutes: 15, barsMinutes: 15 },
  },
  /** Как часто worker проверяет, не пора ли обновить календарь (скачивается раз в calendarRefreshHours). */
  calendarCheckMinutes: 5,
  /** Экран бумаги во время торгов сам обновляет цену и график, секунд. */
  clientRefreshSeconds: 60,
  /** Если котировки не обновлялись дольше — «данные задерживаются», сделки недоступны. */
  staleAfterMinutes: 30,
  /**
   * Сколько дней истории подтягивать. Дневные — 5 лет: вкладка графика «Всё»
   * и доходность дивидендов прошлых лет (цена закрытия перед отсечкой).
   */
  history: { m10Days: 4, h1Days: 10, d1Days: 1830 },
  /** Сколько хранить мелкие свечи, дней. */
  retention: { m10Days: 5, h1Days: 12 },
  /** Таймфреймы графика: интервал свечей и глубина в днях (day — последний торговый день). */
  chart: {
    day: { interval: "M10", days: 1 },
    week: { interval: "H1", days: 7 },
    month: { interval: "D1", days: 31 },
    halfYear: { interval: "D1", days: 183 },
    year: { interval: "D1", days: 365 },
    all: { interval: "D1", days: 1830 },
  },
  /**
   * Бета бумаги к индексу МосБиржи: по дневным доходностям за `days` дней.
   * Пересчёт worker'ом раз в сутки; меньше `minObservations` общих дней — бету не показываем.
   */
  beta: { indexSecid: "IMOEX", days: 365, minObservations: 60, recalcHours: 24 },
  /** «Выплата за год» и дивидендная доходность — по выплатам с отсечкой за последние N дней. */
  dividendWindowDays: 365,
  /** Таймаут одного запроса к ISS, секунд. */
  requestTimeoutSeconds: 15,
  /** Как часто обновлять календарь биржи (рабочие дни, торги выходного дня), часов. */
  calendarRefreshHours: 6,
  /** Если worker не работал — на сколько дней назад догонять пропущенные снимки портфелей. */
  snapshotCatchUpDays: 14,
  /**
   * Часы непрерывных торгов акциями (МСК). Какие дни торговые — из календаря ISS,
   * часы — из опубликованного расписания Мосбиржи (в ISS их нет). Сменится расписание — править здесь.
   */
  sessions: {
    weekday: [
      { from: "07:00", to: "18:40" }, // утренняя + основная сессия
      { from: "19:05", to: "23:50" }, // вечерняя сессия
    ],
    weekend: [{ from: "10:00", to: "19:00" }], // торги выходного дня
  },
} as const;

// ───────────────────────────── Уровни ─────────────────────────────
// Переход на 2-й уровень — 100 XP, каждый следующий переход на 50 XP дороже.
// Итого для 15-го уровня нужно 5 950 XP.
export const levels = {
  max: 15,
  firstStepXp: 100,
  stepIncrementXp: 50,
  /** Титул по уровню (индекс = уровень − 1). */
  titles: [
    "Новичок",
    "Любопытный",
    "Наблюдатель",
    "Ученик биржи",
    "Начинающий инвестор",
    "Исследователь рынка",
    "Знаток акций",
    "Аналитик",
    "Собиратель портфеля",
    "Опытный инвестор",
    "Эксперт рынка",
    "Мастер диверсификации",
    "Финансовый наставник",
    "Гуру биржи",
    "Легенда биржи",
  ],
  /** Рамка аватара за уровень. */
  frames: { 5: "bronze", 10: "silver", 15: "gold" },
  /** Пополнение рубликов за уровень (не входит в доходность рейтинга). */
  rublikRewards: { 10: 10_000 } as Record<number, number>,
} as const;

/** Суммарный XP, нужный для достижения уровня `level` (1 → 0, 2 → 100, 3 → 250, … 15 → 5 950). */
export function xpForLevel(level: number): number {
  const steps = Math.min(Math.max(level, 1), levels.max) - 1;
  return steps * levels.firstStepXp + (levels.stepIncrementXp * steps * (steps - 1)) / 2;
}

/** Уровень по суммарному XP. */
export function levelForXp(xp: number): number {
  let level = 1;
  while (level < levels.max && xp >= xpForLevel(level + 1)) level++;
  return level;
}

// ───────────────────────────── Жильё ─────────────────────────────
// Стадия не хранится в БД — вычисляется из уровня. В MVP 3 стадии.
export const housing = {
  stages: [
    { stage: 1, minLevel: 1, name: "Сарайчик на курьих ножках" },
    { stage: 2, minLevel: 5, name: "Комната" },
    { stage: 3, minLevel: 10, name: "Студия" },
  ],
} as const;

// ───────────────────────────── Обучение: XP, монеты, рублики ─────────────────────────────
// Награда за урок, тест, челлендж и экзамен даётся один раз (ключ идемпотентности в LedgerEntry).
export const learning = {
  lessonRead: { xp: 10, coins: 10 },
  lessonTest: {
    questions: 5,
    xpPerCorrect: 10,
    /** Бонус за 5/5 с первой попытки. */
    perfectFirstTryBonusXp: 20,
    /** Сдан, если верных ответов не меньше. Иначе — «Пройти ещё раз» / «Перечитать урок». */
    passCorrect: 4,
    coinsOnPass: 15,
    /** Доля верных для бонуса монет. */
    coinsBonusThreshold: 0.9,
    coinsBonus: 10,
  },
  exam: {
    passShare: 0.8,
    xp: 100,
    rubliks: 10_000,
  },
  challenge: {
    xp: 30,
    bestOptionBonusXp: 30,
    coins: 25,
  },
  quiz: {
    durationSeconds: 120,
    xpPerCorrect: 5,
    /** XP начисляются только за первые раунды в день. */
    rewardedRoundsPerDay: 3,
  },
  /** Медали за тесты в профиле: доля верных ответов. */
  medals: { gold: 0.9, silver: 0.7 },
  dailyTask: { coins: 15 },
} as const;

// ───────────────────────────── Онбординг ─────────────────────────────
export const onboarding = {
  /** Миссия №1 «Твоя первая акция». */
  firstMissionXp: 50,
  /** Стартовые монеты: онбординг, первый урок и создание персонажа. Хватает на первый предмет. */
  startBonusCoins: 100,
  /**
   * Тест после приветствия: уровень знаний.
   * Ответы на вопросы опыта (2, 6) и уверенности (3) — баллы 0–3.
   * Балл = взвешенная сумма; уровень дополнительно ограничен «согласием» ответов,
   * чтобы один ответ не решал всё.
   */
  levelScoring: {
    weights: { experience: 0.4, practice: 0.35, confidence: 0.25 },
    /** Порог взвешенного балла (0–3). */
    intermediateFrom: 1,
    advancedFrom: 2,
    /** Сколько из трёх ответов должны быть не ниже уровня (и хотя бы один из них — про опыт). */
    minAgreeingAnswers: 2,
  },
  /** Тест: маршрут. Голос вопроса 7 «Как начать» весит больше остальных. */
  routeVoting: { defaultWeight: 1, startQuestionWeight: 2 },
} as const;

// ───────────────────────────── Стрик ─────────────────────────────
// Продлевают: урок, тест, челлендж, викторина. Биржа НЕ продлевает.
export const streak = {
  freezeEveryDays: 7,
  maxFreezes: 2,
} as const;

// ───────────────────────────── «Разбор ошибок» ─────────────────────────────
// Капитал упал ниже порога → блок разбора ошибок; за прохождение один раз рублики.
// Пополнение не входит в доходность рейтинга.
export const mistakesReview = {
  thresholdShareOfStart: 0.1,
  rubliks: 20_000,
  oncePerAccount: true,
} as const;

// ───────────────────────────── Достижения ─────────────────────────────
// Награда определяется редкостью. Мемные — только XP.
export const achievementRewards = {
  BRONZE: { xp: 25, coins: 20 },
  SILVER: { xp: 50, coins: 60 },
  GOLD: { xp: 100, coins: 150 },
  LEGEND: { xp: 200, coins: 400 },
  MEME: { xp: 15, coins: 0 },
} as const;

// ───────────────────────────── Рейтинг ─────────────────────────────
export const rating = {
  minLevel: 5,
  /** Главная вкладка «Портфель»: балл = TWR% − k × макс. просадка% за неделю. */
  drawdownPenalty: 0.5,
  groupSize: 30,
  maxLevelSpreadInGroup: 5,
  promoteTop: 5,
  demoteBottom: 5, // в Бронзе понижения нет
  /** Не заходил столько дней — исключается из новых групп. */
  sleepAfterDays: 14,
  /** Пересчёт и снимок портфеля (МСК). */
  snapshotTimeMsk: "00:30",
  weekClosesMsk: "Sun 23:59",
  eligibility: {
    minDistinctPapers: 3,
    maxSingleShare: 0.5,
    minTradesEver: 1,
  },
  season: { weeks: 4 },
  /** Пилот: 2 недели, одна общая группа, без понижений, демо-трейдеры добивают группу. */
  season0: { weeks: 2, singleGroup: true, demotions: false, fillWithDemo: true },
  weekRewardsCoins: {
    place1: 60,
    places2to3: 40,
    places4to5: 25,
    eligible: 10,
    demoted: 0,
  },
  seasonRewardsCoins: {
    place1: 300,
    place2: 200,
    place3: 150,
    places4to10: 80,
    played3Weeks: 40,
  },
  tierRewardsCoins: { SILVER: 20, GOLD: 50, PLATINUM: 100 },
  hallOfFameSize: 10,
  knowledge: { topN: 3, coins: 100, title: "Эрудит" },
} as const;

// ───────────────────────────── Прочность портфеля (1–5 звёзд) ─────────────────────────────
export const portfolioStrength = {
  /** Звезда за базовый портфель + по одной за каждое условие. */
  minPapersA: 3,
  minPapersB: 5,
  maxSingleShare: 0.35,
  minSectors: 3,
} as const;

// ───────────────────────────── Гардероб ─────────────────────────────
export const wardrobe = {
  /** Диапазоны цен по редкости, монеты. Легендарные не продаются. */
  priceRanges: {
    COMMON: [60, 120],
    RARE: [250, 400],
    EPIC: [800, 1_200],
  },
  refundWindowMinutes: 10,
  maxSavingsGoals: 1,
  /** Подсказка копилки-цели: «это примерно N уроков». */
  coinsPerLessonEstimate: 50,
} as const;

// ───────────────────────────── Профиль и аккаунт ─────────────────────────────
export const profile = {
  nickname: {
    minLength: 3,
    maxLength: 16,
    pattern: /^[A-Za-zА-Яа-яЁё0-9_]+$/,
    changeCooldownDays: 30,
    tempPrefix: "Игрок_",
    /** Сколько символов сырого ввода принимает сервер до автофильтра (защита от мусора). */
    maxRawInputLength: 64,
  },
  /** Случайный publicId: 8 цифр. */
  publicIdRange: [10_000_000, 99_999_999],
  /** Сколько раз пробуем новый publicId при коллизии. */
  publicIdMaxAttempts: 10,
  showcaseSlots: 3,
  minAge: 14,
  accountDeletionGraceDays: 30,
  notifications: { maxPerDay: 1, quietFrom: "21:00", quietTo: "08:00" },
} as const;

// ───────────────────────────── Вход ─────────────────────────────
export const auth = {
  /** Код из письма: цифр. */
  otpLength: 6,
  /** Срок жизни кода, секунд. */
  otpTtlSeconds: 10 * 60,
  /** Попыток ввода одного кода. */
  otpMaxAttempts: 5,
  /** Повторная отправка на ту же почту — не чаще, секунд. */
  otpResendCooldownSeconds: 60,
  /**
   * Лимит Better Auth по IP на отправку и проверку кода (запросов в окно).
   * Высокий намеренно: в школе весь класс выходит через один IP.
   * Основная защита — лимиты по почте выше (пауза и число попыток).
   */
  ipRateLimit: { windowSeconds: 60, max: 100 },
  /** Версия текста согласия на обработку данных. Меняется вместе с текстом. */
  consentVersion: "2026-11-22",
} as const;
