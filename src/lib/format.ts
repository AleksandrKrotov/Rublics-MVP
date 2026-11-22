// Форматирование чисел и дат для интерфейса (ru-RU, московское время).

/** Знак валюты рубликов. Одна константа — легко поменять. */
export const RUBLIK_SIGN = "₽";

const toNum = (v: number | string) => (typeof v === "number" ? v : Number(v));

export function formatMoney(v: number | string, { signed = false } = {}) {
  const n = toNum(v);
  const s = new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: signed ? "exceptZero" : "auto",
  }).format(n);
  return `${s} ${RUBLIK_SIGN}`;
}

/** Цена бумаги: копейки, для дешёвых бумаг — до 4 знаков. */
export function formatPrice(v: number | string) {
  const n = toNum(v);
  return `${new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: n < 10 ? 4 : 2,
  }).format(n)} ${RUBLIK_SIGN}`;
}

export function formatPct(v: number | string, { signed = true } = {}) {
  const n = toNum(v);
  return `${new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: signed ? "exceptZero" : "auto",
  }).format(n)} %`;
}

export function formatInt(v: number) {
  return new Intl.NumberFormat("ru-RU").format(v);
}

/** 1 лот, 2 лота, 5 лотов */
export function plural(n: number, [one, few, many]: [string, string, string]) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

const MSK = "Europe/Moscow";

export function formatTimeMsk(d: Date) {
  return new Intl.DateTimeFormat("ru-RU", { timeZone: MSK, hour: "2-digit", minute: "2-digit" }).format(d);
}

export function formatDateMsk(d: Date, withYear = false) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: MSK,
    day: "numeric",
    month: "long",
    ...(withYear && { year: "numeric" }),
  }).format(d);
}

export function formatDateTimeMsk(d: Date) {
  return `${formatDateMsk(d)}, ${formatTimeMsk(d)}`;
}

/** Полночь по Москве = цена закрытия прошлого дня без точного времени. */
function isMskMidnight(d: Date) {
  return formatTimeMsk(d) === "00:00";
}

/** Строка статуса котировки: идут ли торги и на какой момент цена. */
export function quoteStatusText(q: { tradingStatus: string | null; priceAt: Date | null }) {
  const trading = q.tradingStatus === "T";
  if (!q.priceAt) return trading ? "Идут торги" : "Торги закрыты";
  if (trading) return `Идут торги · цена на ${formatTimeMsk(q.priceAt)}`;
  if (isMskMidnight(q.priceAt)) return `Торги закрыты · цена закрытия ${formatDateMsk(q.priceAt)}`;
  return `Торги закрыты · последняя цена ${formatDateTimeMsk(q.priceAt)}`;
}
