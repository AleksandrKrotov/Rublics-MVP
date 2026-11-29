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

const WEEKDAY_ACC = ["в воскресенье", "в понедельник", "во вторник", "в среду", "в четверг", "в пятницу", "в субботу"];

/** «сегодня в 19:05», «завтра в 07:00», «в понедельник, 24 ноября, в 07:00». */
export function formatOpensAt(d: Date, now: Date = new Date()) {
  const dayKey = (x: Date) => new Date(x.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const diffDays = Math.round(
    (new Date(`${dayKey(d)}T00:00:00Z`).getTime() - new Date(`${dayKey(now)}T00:00:00Z`).getTime()) / 86_400_000,
  );
  const time = formatTimeMsk(d);
  if (diffDays === 0) return `сегодня в ${time}`;
  if (diffDays === 1) return `завтра в ${time}`;
  const weekday = WEEKDAY_ACC[new Date(`${dayKey(d)}T00:00:00Z`).getUTCDay()];
  return `${weekday}, ${formatDateMsk(d)}, в ${time}`;
}

/** «завтра, 27 ноября, в 07:00» / «в субботу, 29 ноября, в 10:00» — дата и время всегда, без обратного отсчёта. */
export function formatOpensAtFull(d: Date, now: Date = new Date()) {
  const dayKey = (x: Date) => new Date(x.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const diffDays = Math.round(
    (new Date(`${dayKey(d)}T00:00:00Z`).getTime() - new Date(`${dayKey(now)}T00:00:00Z`).getTime()) / 86_400_000,
  );
  const prefix =
    diffDays === 0 ? "сегодня" : diffDays === 1 ? "завтра" : WEEKDAY_ACC[new Date(`${dayKey(d)}T00:00:00Z`).getUTCDay()];
  return `${prefix}, ${formatDateMsk(d)}, в ${formatTimeMsk(d)}`;
}

/** Время последнего обновления данных: «сегодня в 12:40», «вчера, 27 ноября, в 18:40», «25 ноября в 18:40». */
export function formatUpdatedAt(d: Date, now: Date = new Date()) {
  const dayKey = (x: Date) => new Date(x.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const diffDays = Math.round(
    (new Date(`${dayKey(now)}T00:00:00Z`).getTime() - new Date(`${dayKey(d)}T00:00:00Z`).getTime()) / 86_400_000,
  );
  const time = formatTimeMsk(d);
  if (diffDays === 0) return `сегодня в ${time}`;
  if (diffDays === 1) return `вчера, ${formatDateMsk(d)}, в ${time}`;
  return `${formatDateMsk(d, dayKey(d).slice(0, 4) !== dayKey(now).slice(0, 4))} в ${time}`;
}

/**
 * Строка статуса котировки: идут ли торги и на какой момент цена.
 * open — по расписанию биржи (статус ISS запаздывает на 15 минут); если не передан — по статусу ISS.
 */
export function quoteStatusText(q: { tradingStatus: string | null; priceAt: Date | null }, open?: boolean) {
  const trading = open ?? q.tradingStatus === "T";
  if (!q.priceAt) return trading ? "Идут торги" : "Торги закрыты";
  if (trading) return `Идут торги · цена на ${formatTimeMsk(q.priceAt)}`;
  if (isMskMidnight(q.priceAt)) return `Торги закрыты · цена закрытия ${formatDateMsk(q.priceAt)}`;
  return `Торги закрыты · последняя цена ${formatDateTimeMsk(q.priceAt)}`;
}

// ── Формат макетов биржи: «312,40 ₽», «−3 124 ₽», «+1,2%», «6,2 трлн ₽» ──

const MINUS = "−";

/** Знак для изменений: «+» и типографский минус «−». Ноль — без знака. */
export function signOf(n: number) {
  return n > 0 ? "+" : n < 0 ? MINUS : "";
}

/** Значение после округления до decimals знаков (для знака «+/−»: −0,04 → 0). */
function rounded(n: number, decimals: number) {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function grouped(n: number, decimals: number) {
  return new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(n));
}

/** Сумма в рубликах: «1 248 560 ₽», «312,40 ₽»; signed — «+6 297 ₽» / «−3 124 ₽». */
export function formatRub(
  v: number | string,
  { decimals = 2 as number | "auto", signed = false }: { decimals?: number | "auto"; signed?: boolean } = {},
) {
  const n = toNum(v);
  // «auto»: копейки — только если они есть (3 124 ₽, но 3 125,56 ₽)
  if (decimals === "auto") decimals = Math.round(Math.abs(n) * 100) % 100 === 0 ? 0 : 2;
  // Знак — по тому, что видно на экране: −0,3 ₽ при целых рублях — это «0 ₽», а не «−0 ₽»
  const shown = rounded(n, decimals);
  const sign = signed ? signOf(shown) : shown < 0 ? MINUS : "";
  return `${sign}${grouped(n, decimals)} ${RUBLIK_SIGN}`;
}

/** Процент с одним знаком: «+1,2%», «−0,8%»; signed = false — «11,8%». */
export function formatPct1(v: number, { signed = true, decimals = 1 } = {}) {
  const shown = rounded(v, decimals);
  const sign = signed ? signOf(shown) : shown < 0 ? MINUS : "";
  return `${sign}${grouped(v, decimals)}%`;
}

/** Обычное число с одним знаком после запятой: «0,9», «4,1». */
export function formatNum1(v: number, decimals = 1) {
  return `${v < 0 ? MINUS : ""}${grouped(v, decimals)}`;
}

/** Крупная сумма коротко: «6,2 трлн ₽», «5,7 млрд ₽», «820 млн ₽». */
export function formatCompactRub(v: number) {
  const abs = Math.abs(v);
  const units: [number, string][] = [
    [1e12, "трлн"],
    [1e9, "млрд"],
    [1e6, "млн"],
    [1e3, "тыс."],
  ];
  for (const [base, label] of units) {
    if (abs >= base) {
      const x = v / base;
      const decimals = Math.abs(x) < 100 ? 1 : 0;
      return `${v < 0 ? MINUS : ""}${grouped(x, decimals).replace(/,0$/, "")} ${label} ${RUBLIK_SIGN}`;
    }
  }
  return formatRub(v, { decimals: 0 });
}

/** Дата «24.05.2027». */
export function formatDateNumeric(d: Date) {
  return new Intl.DateTimeFormat("ru-RU", { timeZone: MSK, day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}
