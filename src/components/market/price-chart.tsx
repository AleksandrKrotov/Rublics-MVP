"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatDateMsk, formatPct1, formatRub, formatTimeMsk } from "@/lib/format";
import { cn } from "@/lib/utils";

type Timeframe = "day" | "week" | "month" | "halfYear" | "year" | "all";
type Point = { t: number; c: number };

// Кнопки периода и подпись изменения — как в макете «2.1 · Бумага — Основная»
const TABS: { tf: Timeframe; label: string; period: string }[] = [
  { tf: "day", label: "1Д", period: "за 1Д" },
  { tf: "week", label: "1Н", period: "за 1Н" },
  { tf: "month", label: "1М", period: "за 1М" },
  { tf: "halfYear", label: "6М", period: "за 6М" },
  { tf: "year", label: "1Г", period: "за 1Г" },
  { tf: "all", label: "Всё", period: "за всё время" },
];

const W = 361;
const H = 180;
const PAD_Y = 8;

function pointLabel(tf: Timeframe, t: number) {
  const d = new Date(t);
  if (tf === "day") return formatTimeMsk(d);
  if (tf === "week") return `${formatDateMsk(d)}, ${formatTimeMsk(d)}`;
  return formatDateMsk(d, tf === "year" || tf === "all" || tf === "halfYear");
}

/**
 * График цены из нашей БД (свечи от worker, хвост — по текущей цене).
 * refreshSeconds — во время торгов перезапрашиваем точки, чтобы хвост двигался вместе с ценой.
 */
export function PriceChart({
  secid,
  refreshSeconds,
  header,
}: {
  secid: string;
  refreshSeconds?: number;
  /** Цена и изменение за сутки — над строкой изменения за период. */
  header?: React.ReactNode;
}) {
  const [tf, setTf] = useState<Timeframe>("month");
  // Результат загрузки привязан к периоду: пока он не совпал с выбранным — идёт загрузка
  const [state, setState] = useState<{ tf: Timeframe; points: Point[]; error: boolean } | null>(null);
  const [tick, setTick] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/market/${encodeURIComponent(secid)}/bars?tf=${tf}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data: { points: Point[] }) => !cancelled && setState({ tf, points: data.points, error: false }))
      .catch(() => !cancelled && setState((s) => (s?.tf === tf && tick > 0 ? s : { tf, points: [], error: true })));
    return () => {
      cancelled = true;
    };
  }, [secid, tf, tick]);

  // Периодическое обновление: без мигания (точки заменяются, когда пришли новые), только видимой вкладке
  useEffect(() => {
    if (!refreshSeconds) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") setTick((t) => t + 1);
    }, refreshSeconds * 1000);
    return () => clearInterval(timer);
  }, [refreshSeconds]);

  const loading = state?.tf !== tf;
  const error = !loading && Boolean(state?.error);
  const points = useMemo(() => (state?.tf === tf ? state.points : []), [state, tf]);

  const geometry = useMemo(() => {
    if (points.length < 2) return null;
    const values = points.map((p) => p.c);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const xy = points.map((p, i) => ({
      x: (i / (points.length - 1)) * W,
      y: PAD_Y + (1 - (p.c - min) / span) * (H - PAD_Y - 8),
    }));
    const line = xy.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    return { xy, line, area: `${line} L${W} ${H - 1} L0 ${H - 1} Z`, min, max };
  }, [points]);

  const first = points[0]?.c;
  const last = points.at(-1)?.c;
  const periodPct = first && last ? ((last - first) / first) * 100 : null;
  const up = (periodPct ?? 0) >= 0;
  const active = hover != null ? points[hover] : null;

  function onPointer(e: React.PointerEvent<SVGSVGElement>) {
    if (!geometry || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const ratio = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    setHover(Math.round(ratio * (points.length - 1)));
  }

  const label = TABS.find((t) => t.tf === tf)!;
  return (
    <>
      <div className="flex flex-col gap-1">
        {header}
        <div className={cn("min-h-5 text-sm font-medium", active ? "text-t2" : up ? "text-pos" : "text-neg")}>
          {active
            ? `${formatRub(active.c)} · ${pointLabel(tf, active.t)}`
            : periodPct != null
              ? `${formatPct1(periodPct)} ${label.period}`
              : null}
        </div>
      </div>

      <div>
        <div className="relative h-[180px]">
          {loading && <div className="absolute inset-0 animate-pulse rounded-2xl bg-hair/40" />}
          {!loading && (error || !geometry) && (
            <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-white px-6 text-center text-sm text-t2">
              {error ? "Не получилось загрузить график" : "Пока нет данных для графика за этот период"}
            </div>
          )}
          {!loading && geometry && (
            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="none"
              className="block h-full w-full touch-none overflow-visible"
              role="img"
              aria-label={`График цены, изменение ${label.period} ${periodPct != null ? formatPct1(periodPct) : ""}`}
              onPointerMove={onPointer}
              onPointerDown={onPointer}
              onPointerLeave={() => setHover(null)}
            >
              <line x1="0" y1={H - 1} x2={W} y2={H - 1} stroke="#e4e4e0" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              <path d={geometry.area} fill={up ? "#22c55e" : "#e9110b"} fillOpacity="0.12" />
              <path
                d={geometry.line}
                fill="none"
                stroke={up ? "#22c55e" : "#e9110b"}
                strokeWidth="2.2"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {hover != null && (
                <line
                  x1={geometry.xy[hover].x}
                  x2={geometry.xy[hover].x}
                  y1={0}
                  y2={H}
                  stroke="#a3a3a3"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
          )}
        </div>
        <div role="group" aria-label="Период графика" className="flex gap-1 pt-3">
          {TABS.map((t) => (
            <button
              key={t.tf}
              type="button"
              aria-pressed={tf === t.tf}
              onClick={() => {
                setHover(null);
                setTf(t.tf);
              }}
              className={cn(
                "h-8 flex-1 rounded-[10px] text-[13px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
                tf === t.tf ? "bg-ink text-white" : "text-t2",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
