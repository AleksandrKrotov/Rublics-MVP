// Значения строк «Финансовых показателей» — строками для экрана. Нет данных — «—». Чистая функция.

import type { CompanyCard, Sourced } from "@/content/companies/types";
import type { IndicatorKey } from "@/content/indicator-hints";
import { formatCompactRub, formatNum1, formatPct1, formatRub, plural } from "@/lib/format";

export const NO_VALUE = "—";

export type IndicatorInput = {
  capitalization: number | null;
  valueToday: number | null;
  range: { low: number; high: number } | null;
  dividendYield: number | null;
  beta: number | null;
  lotSize: number;
  fundamentals: CompanyCard["fundamentals"] | null;
};

function rangeText(r: { low: number; high: number }) {
  const d = r.high < 100 ? 2 : 0;
  const num = (v: number) => formatRub(v, { decimals: d }).replace(/ ₽$/, "");
  return `${num(r.low)} – ${num(r.high)} ₽`;
}

export function indicatorValues(x: IndicatorInput): Record<IndicatorKey, string> {
  const f = x.fundamentals;
  const or = <T,>(v: T | null | undefined, fmt: (v: T) => string) => (v == null ? NO_VALUE : fmt(v));
  // Числа из контента — только проверенные человеком (verified), иначе «—»
  const ok = (v: Sourced | null | undefined) => (v && v.verified ? v.value : null);
  return {
    cap: or(x.capitalization, formatCompactRub),
    pe: or(ok(f?.pe), (v) => formatNum1(v)),
    pb: or(ok(f?.pb), (v) => formatNum1(v)),
    ps: or(ok(f?.ps), (v) => formatNum1(v)),
    revenue: or(ok(f?.revenue), formatCompactRub),
    netIncome: or(ok(f?.netIncome), formatCompactRub),
    eps: or(ok(f?.eps), (v) => formatRub(v, { decimals: "auto" })),
    roe: or(ok(f?.roe), (v) => formatPct1(v, { signed: false })),
    divYield: or(x.dividendYield, (v) => formatPct1(v, { signed: false })),
    divYear: or(ok(f?.dividendPerYear), (v) => (v === 0 ? "не платила" : `${formatRub(v, { decimals: "auto" })} на акцию`)),
    payout: or(ok(f?.payoutRatio), (v) => formatPct1(v, { signed: false, decimals: 0 })),
    volume: or(x.valueToday, (v) => (v === 0 ? NO_VALUE : formatCompactRub(v))),
    range: or(x.range, rangeText),
    beta: or(x.beta, (v) => formatNum1(v)),
    lot: `${x.lotSize} ${plural(x.lotSize, ["акция", "акции", "акций"])}`,
  };
}

/** «26.02.2026» из «2026-02-26». */
export function asOfText(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}
