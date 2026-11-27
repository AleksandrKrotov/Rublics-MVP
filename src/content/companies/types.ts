// Карточки компаний: описание, показатели из отчётности и история дивидендов.
// Данные из открытых источников, меняются редко (раз в отчётный период) — обновляет контент вручную.
// У каждого числа — источник (ссылка) и дата «данные на». Игроку показываем только проверенные (verified: true).
// Инструкция для проверяющего — README.md в этой папке.

import type { SectorId } from "./sectors";

/** Значение из открытого источника. */
export type Sourced = {
  value: number;
  /** Ссылка на страницу, откуда взято число. */
  source: string;
  /** Пояснение для проверяющего (не показывается игроку). */
  note?: string;
  /** Человек сверил число с первоисточником. Пока false — на экране «—». */
  verified: boolean;
  /** Требует особого внимания при проверке: что именно не сходится. */
  needsReview?: string;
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
  /** Человек сверил выплату с раскрытием эмитента. Пока false — выплату не показываем. */
  verified: boolean;
};

export type CompanyCard = {
  secid: string;
  /**
   * Сектор (отрасль) — по открытым данным: в какой отраслевой индекс Мосбиржи входит акция.
   * Это классификация, а не число: показывается игроку и до проверки (verified — для проверяющего).
   */
  sector: { value: SectorId; source: string; verified: boolean };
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
