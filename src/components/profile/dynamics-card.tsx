"use client";

// «Динамика» во вкладке «Портфель» профиля (макет «13.2»): стоимость, изменение и график за месяц / всё время.
// «Сезон» — вместе с рейтингом.
import { useState } from "react";
import { chartPoints } from "@/lib/portfolio/analytics-math";
import { formatPct1, formatRub } from "@/lib/format";
import { StaleDataNotice } from "@/components/market/stale-notice";
import { cn } from "@/lib/utils";

type Period = { abs: number; pct: number | null; points: number[] };
const PERIODS = [
  { id: "month", label: "Месяц", suffix: "за месяц" },
  { id: "allTime", label: "Всё время", suffix: "за всё время" },
] as const;

export function DynamicsCard({
  total,
  anyStale,
  lastSyncedAt,
  periods,
}: {
  total: number;
  anyStale: boolean;
  lastSyncedAt: string | null;
  periods: Record<"month" | "allTime", Period> }) {
  const [tf, setTf] = useState<"month" | "allTime">("allTime");
  const p = periods[tf];
  const up = p.abs >= 0;
  const color = up ? "#22c55e" : "#e9110b";
  const { line, area } = chartPoints(p.points, 329, 110, 8);
  const suffix = PERIODS.find((x) => x.id === tf)!.suffix;

  return (
    <div className="flex flex-col gap-3 rounded-3xl bg-white p-4" data-testid="profile-dynamics">
      <span className="text-[17px] font-bold">Динамика</span>
      <div className="flex flex-col gap-0.5">
        <span className="text-[32px] leading-[1.1] font-bold">{formatRub(total, { decimals: 0 })}</span>
        <span className={cn("text-[15px] font-semibold", p.abs === 0 ? "text-t2" : up ? "text-pos" : "text-neg")}>
          {formatRub(p.abs, { decimals: 0, signed: true })}
          {p.pct != null && ` · ${formatPct1(p.pct)}`} {suffix}
        </span>
        {anyStale && <StaleDataNotice syncedAt={lastSyncedAt} className="mt-1" />}
      </div>
      <svg viewBox="0 0 329 126" width="100%" height="126" role="img" aria-label="График стоимости портфеля" className="block overflow-visible">
        <line x1="0" y1="125" x2="329" y2="125" stroke="#e4e4e0" strokeWidth="1" />
        <polygon points={area} fill={color} fillOpacity="0.12" />
        <polyline points={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <div className="flex self-start rounded-xl bg-page p-0.5" role="group" aria-label="Период">
        {PERIODS.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={tf === x.id}
            onClick={() => setTf(x.id)}
            className={cn(
              "h-8 rounded-[10px] px-3.5 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
              tf === x.id ? "bg-white shadow-[0_1px_2px_rgba(0,0,0,0.1)]" : "text-t2",
            )}
          >
            {x.label}
          </button>
        ))}
      </div>
    </div>
  );
}
