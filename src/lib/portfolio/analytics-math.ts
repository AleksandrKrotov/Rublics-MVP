// Аналитика портфеля (макет «3 · Аналитика»): чистые функции — периоды, доход и его разбивка,
// структура портфеля, линия «День», выплаты по месяцам. Загрузка из БД — analytics.ts.

import type { InstrumentType } from "@/generated/prisma/enums";
import { CONCENTRATED_SHARE, STRUCTURE_EXPLAINERS } from "@/content/analytics";
import { addDays } from "@/lib/market/time";

// ── Периоды ──

export const ANALYTICS_PERIODS = [
  { id: "day", label: "День" },
  { id: "month", label: "Месяц" },
  { id: "6m", label: "6 мес." },
  { id: "12m", label: "12 мес." },
  { id: "ytd", label: "Этот год" },
] as const;
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number]["id"];

/** День (МСК), с начала которого считается период. «День» — с начала сегодняшнего дня. */
export function periodStartKey(period: AnalyticsPeriod, todayKey: string): string {
  switch (period) {
    case "day":
      return todayKey;
    case "month":
      return addDays(todayKey, -30);
    case "6m":
      return addDays(todayKey, -182);
    case "12m":
      return addDays(todayKey, -365);
    case "ytd":
      return `${todayKey.slice(0, 4)}-01-01`;
  }
}

// ── Доход за период ──

/** Классы бумаг в разбивке дохода и структуре (как в свитчере каталога). */
export const CLASS_LABELS: Record<InstrumentType, string> = {
  STOCK: "Акции",
  BOND: "Облигации",
  FUTURE: "Фьючерсы",
  CURRENCY: "Валюта и металлы",
  METAL: "Валюта и металлы",
};
const CLASS_ORDER: InstrumentType[] = ["STOCK", "BOND", "FUTURE", "CURRENCY", "METAL"];

export type ClassFlows = {
  type: InstrumentType;
  /** Стоимость бумаг класса на начало периода и сейчас. */
  start: number;
  end: number;
  /** Деньги от сделок за период: продажи − покупки (без комиссии). */
  tradeNet: number;
};

export type IncomeInput = {
  startTotal: number;
  endTotal: number;
  /** Игровые пополнения за период (стартовый капитал, награды) — не доход. */
  flows: number;
  classes: ClassFlows[];
  /** Комиссии за период (≤ 0). */
  commissions: number;
  dividends: number;
  coupons: number;
};

export type IncomeRow = { key: string; label: string; value: number };

/**
 * Общий доход = стоимость сейчас − стоимость на начало − игровые пополнения.
 * Разбивка: по классу — изменение стоимости + деньги от сделок; дивиденды, купоны, комиссии.
 * Остаток (если что-то не попало ни в одну строку) — «Прочее», чтобы сумма строк всегда равнялась доходу.
 */
export function incomeBreakdown(x: IncomeInput) {
  const income = round2(x.endTotal - x.startTotal - x.flows);
  const base = x.startTotal + x.flows;
  const pct = base > 0 ? (income / base) * 100 : null;

  const byClass = new Map<string, { label: string; value: number }>();
  for (const type of CLASS_ORDER) {
    const c = x.classes.filter((k) => k.type === type);
    if (c.length === 0 && type !== "STOCK") continue;
    const label = CLASS_LABELS[type];
    const prev = byClass.get(label) ?? { label, value: 0 };
    prev.value += c.reduce((s, k) => s + (k.end - k.start + k.tradeNet), 0);
    byClass.set(label, prev);
  }
  const rows: IncomeRow[] = [...byClass.values()].map((r) => ({ key: `class:${r.label}`, label: r.label, value: round2(r.value) }));
  rows.push(
    { key: "dividends", label: "Дивиденды", value: round2(x.dividends) },
    { key: "coupons", label: "Купоны", value: round2(x.coupons) },
    { key: "commissions", label: "Комиссии", value: round2(x.commissions) },
  );
  const other = round2(income - rows.reduce((s, r) => s + r.value, 0));
  if (Math.abs(other) >= 0.01) rows.push({ key: "other", label: "Прочее", value: other });

  const futures = x.classes.filter((k) => k.type === "FUTURE").reduce((s, k) => s + (k.end - k.start + k.tradeNet), 0);
  return { income, pct, rows, futures: round2(futures), flows: round2(x.flows) };
}

// ── Структура портфеля ──

export type StructureMode = "assets" | "companies" | "sectors" | "currency";
export const STRUCTURE_MODES: { id: StructureMode; label: string }[] = [
  { id: "assets", label: "Активы" },
  { id: "companies", label: "Компании" },
  { id: "sectors", label: "Отрасли" },
  { id: "currency", label: "Валюты" },
];

export type StructureHolding = { name: string; type: InstrumentType; sector: string | null; currency: string; value: number };
export type StructureItem = { key: string; label: string; value: number; share: number; cash: boolean };

const CASH_LABEL = "Деньги";
/** Компаний на диаграмме не больше — остальные складываются в «Другие». */
export const STRUCTURE_MAX_ITEMS = 6;

function currencyLabel(code: string) {
  return code === "RUB" || code === "SUR" ? "Рубли" : code;
}

/** Доли портфеля по режиму. «Деньги» — свободные рублики, всегда в конце. Сумма долей — 1. */
export function portfolioStructure(mode: StructureMode, holdings: StructureHolding[], cash: number): StructureItem[] {
  const total = holdings.reduce((s, h) => s + h.value, 0) + Math.max(cash, 0);
  if (total <= 0) return [];
  const groups = new Map<string, number>();
  const add = (label: string, v: number) => groups.set(label, (groups.get(label) ?? 0) + v);

  if (mode === "currency") {
    add("Рубли", Math.max(cash, 0));
    for (const h of holdings) add(currencyLabel(h.currency), h.value);
    return sortItems([...groups].map(([label, value]) => ({ key: label, label, value, share: value / total, cash: false })));
  }
  for (const h of holdings) {
    const label = mode === "assets" ? CLASS_LABELS[h.type] : mode === "sectors" ? (h.sector ?? "Без отрасли") : h.name;
    add(label, h.value);
  }
  let items = sortItems([...groups].map(([label, value]) => ({ key: label, label, value, share: value / total, cash: false })));
  if (items.length > STRUCTURE_MAX_ITEMS) {
    const rest = items.slice(STRUCTURE_MAX_ITEMS - 1);
    const value = rest.reduce((s, i) => s + i.value, 0);
    items = [...items.slice(0, STRUCTURE_MAX_ITEMS - 1), { key: "other", label: "Другие", value, share: value / total, cash: false }];
  }
  if (cash > 0) items.push({ key: "cash", label: CASH_LABEL, value: cash, share: cash / total, cash: true });
  return items;
}

function sortItems(items: StructureItem[]) {
  return items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
}

// ── Линия «День»: стоимость по 10-минутным свечам ──

export type IntradayInput = {
  start: number; // начало дня, мс
  now: number;
  startCash: number;
  startQty: Record<string, number>;
  startPrice: Record<string, number>;
  /** Движения рубликов за сегодня (сделки, комиссии, награды). */
  cash: { at: number; amount: number }[];
  /** Сделки за сегодня: + купил, − продал (штук). */
  trades: { at: number; instrumentId: string; delta: number; price: number }[];
  /** Свечи M10 за сегодня: время закрытия и цена. */
  bars: Record<string, { at: number; close: number }[]>;
};

/** Точки [время, стоимость]: начало дня, закрытие каждой 10-минутной свечи, сейчас. */
export function intradaySeries(x: IntradayInput): [number, number][] {
  const times = new Set<number>([x.start, x.now]);
  for (const list of Object.values(x.bars)) for (const b of list) if (b.at > x.start && b.at < x.now) times.add(b.at);
  for (const t of x.trades) if (t.at > x.start && t.at < x.now) times.add(t.at);
  const sorted = [...times].sort((a, b) => a - b);

  const ids = new Set([...Object.keys(x.startQty), ...x.trades.map((t) => t.instrumentId)]);
  return sorted.map((t) => {
    let cash = x.startCash;
    for (const c of x.cash) if (c.at <= t) cash += c.amount;
    let value = cash;
    for (const id of ids) {
      let qty = x.startQty[id] ?? 0;
      let price = x.startPrice[id] ?? 0;
      for (const tr of x.trades) {
        if (tr.instrumentId !== id || tr.at > t) continue;
        qty += tr.delta;
        if (!price) price = tr.price;
      }
      const bar = (x.bars[id] ?? []).filter((b) => b.at <= t).at(-1);
      if (bar) price = bar.close;
      value += qty * price;
    }
    return [t, round2(value)];
  });
}

// ── Будущие выплаты по месяцам ──

const MONTHS_SHORT = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"];

/** 12 месяцев начиная с текущего (МСК): подпись и сумма выплат. */
export function payoutMonths(todayKey: string, payouts: { dayKey: string; amount: number }[]) {
  const y = Number(todayKey.slice(0, 4));
  const m = Number(todayKey.slice(5, 7)) - 1;
  return Array.from({ length: 12 }, (_, i) => {
    const month = (m + i) % 12;
    const year = y + Math.floor((m + i) / 12);
    const prefix = `${year}-${String(month + 1).padStart(2, "0")}`;
    const amount = payouts.filter((p) => p.dayKey.startsWith(prefix)).reduce((s, p) => s + p.amount, 0);
    return { label: MONTHS_SHORT[month], amount: round2(amount) };
  });
}

// ── График ──

/** Линия и заливка для SVG W×(T+H+…): x — по порядку точек, y — от минимума до максимума. */
export function chartPoints(values: number[], W: number, H: number, T: number) {
  const v = values.length === 1 ? [values[0], values[0]] : values;
  // Шкала не уже 1% стоимости: изменение на 21 ₽ при 100 000 ₽ не должно выглядеть обвалом
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const span = Math.max(hi - lo, Math.abs(hi) * 0.01);
  const mn = (lo + hi) / 2 - span / 2;
  const line = v
    .map((y, i) => `${((i / (v.length - 1)) * W).toFixed(1)},${(T + H - (span > 0 ? ((y - mn) / span) * H : H / 2)).toFixed(1)}`)
    .join(" ");
  return { line, area: `0,${T + H + 7} ${line} ${W},${T + H + 7}` };
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

// ── Пояснение под диаграммой ──

/** Процент для структуры: «81,8%»; в центре диаграммы целые без «,0»: «100%». */
export function sharePct(share: number, trimZero = false) {
  const s = `${(Math.round(share * 1000) / 10).toFixed(1).replace(".", ",")}%`;
  return trimZero ? s.replace(",0%", "%") : s;
}

/** «Сбербанк — 30,0% портфеля. <текст из src/content/analytics.ts>» */
export function structureExplainer(mode: StructureMode, items: StructureItem[]) {
  const texts = STRUCTURE_EXPLAINERS[mode];
  const top = [...items].sort((a, b) => b.share - a.share)[0];
  if (!top) return texts.onlyCash;
  const onlyCash = items.every((i) => i.cash);
  const papers = items.filter((i) => !i.cash && i.key !== "other");
  const concentrated = papers.some((i) => i.share >= CONCENTRATED_SHARE) && papers.length > 0;
  const text = onlyCash ? texts.onlyCash : concentrated && texts.concentrated ? texts.concentrated : texts.default;
  return `${top.label} — ${sharePct(top.share)} портфеля. ${text}`;
}

/** Сектора кольцевой диаграммы: «#e9110b 0.00% 81.80%» для conic-gradient. */
export function conicStops(shares: number[], colors: string[]) {
  const out: string[] = [];
  let acc = 0;
  shares.forEach((share, i) => {
    const from = acc;
    acc += share * 100;
    out.push(`${colors[i]} ${from.toFixed(2)}% ${Math.min(acc, 100).toFixed(2)}%`);
  });
  return out;
}
