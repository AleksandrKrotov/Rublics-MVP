// Карточки компаний: описание, показатели из отчётности и история дивидендов.
// Данные из открытых источников, меняются редко (раз в отчётный период) — обновляет контент вручную.
// У каждого числа — источник (ссылка) и дата «данные на». ЧЕРНОВИК: значения сверяет человек на контенте.

/** Значение из открытого источника. */
export type Sourced = {
  value: number;
  /** Ссылка на страницу, откуда взято число. */
  source: string;
  /** Пояснение для проверяющего (не показывается игроку). */
  note?: string;
};

export type DividendStatus = "paid" | "approved" | "recommended";

export type DividendRecord = {
  /** Дата закрытия реестра (отсечка), YYYY-MM-DD. */
  recordDate: string;
  /** Выплата на одну обыкновенную акцию, ₽. */
  amount: number;
  /** Выплачен / утверждён собранием акционеров / рекомендован советом директоров. */
  status: DividendStatus;
  /** За какой период (как у эмитента): «2025», «9 мес. 2026», «1 пол. 2026». */
  period: string;
  source: string;
};

export type CompanyCard = {
  secid: string;
  /** Полное название эмитента — строка «Эмитент». */
  issuer: string;
  /** «О компании» — 2–3 предложения понятным языком. */
  about: string;
  fundamentals: {
    /** «Данные на …» — дата отчёта, из которого взяты числа (YYYY-MM-DD). */
    asOf: string;
    /** Какой отчёт: «МСФО за 2025 год». */
    period: string;
    pe: Sourced | null;
    pb: Sourced | null;
    ps: Sourced | null;
    /** Выручка за год, ₽. */
    revenue: Sourced | null;
    /** Чистая прибыль за год, ₽. */
    netIncome: Sourced | null;
    /** Прибыль на акцию, ₽. */
    eps: Sourced | null;
    /** Рентабельность капитала, %. */
    roe: Sourced | null;
    /** Выплата на акцию за отчётный год, ₽. */
    dividendPerYear: Sourced | null;
    /** Доля прибыли на дивиденды, %. */
    payoutRatio: Sourced | null;
  };
  /** История дивидендов (обыкновенные акции), любой порядок. */
  dividends: DividendRecord[];
};
