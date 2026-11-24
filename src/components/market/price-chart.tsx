"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatDateMsk, formatPct, formatPrice, formatTimeMsk } from "@/lib/format";
import { cn } from "@/lib/utils";

type Timeframe = "day" | "week" | "month" | "year";
type Point = { t: number; c: number };

const TABS: { tf: Timeframe; label: string }[] = [
  { tf: "day", label: "День" },
  { tf: "week", label: "Неделя" },
  { tf: "month", label: "Месяц" },
  { tf: "year", label: "Год" },
];

const W = 320;
const H = 160;
const PAD_Y = 8;

function pointLabel(tf: Timeframe, t: number) {
  const d = new Date(t);
  if (tf === "day") return formatTimeMsk(d);
  if (tf === "week") return `${formatDateMsk(d)}, ${formatTimeMsk(d)}`;
  return formatDateMsk(d, tf === "year");
}

/**
 * График цены из нашей БД (свечи от worker, хвост — по текущей цене).
 * refreshSeconds — во время торгов перезапрашиваем точки, чтобы хвост двигался вместе с ценой.
 */
export function PriceChart({ secid, refreshSeconds }: { secid: string; refreshSeconds?: number }) {
  const [tf, setTf] = useState<Timeframe>("day");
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
      y: PAD_Y + (1 - (p.c - min) / span) * (H - PAD_Y * 2),
    }));
    const line = xy.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    return { xy, line, area: `${line} L${W} ${H} L0 ${H} Z`, min, max };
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

  return (
    <div className="space-y-3">
      <div className="flex min-h-10 items-baseline justify-between gap-2 text-sm">
        {active ? (
          <>
            <span className="font-medium">{formatPrice(active.c)}</span>
            <span className="text-muted-foreground">{pointLabel(tf, active.t)}</span>
          </>
        ) : periodPct != null ? (
          <>
            <span className="text-muted-foreground">За период</span>
            <span className={up ? "text-gain" : "text-loss"}>{formatPct(periodPct)}</span>
          </>
        ) : null}
      </div>

      <div className="relative h-40">
        {loading && <div className="absolute inset-0 animate-pulse rounded-xl bg-muted" />}
        {!loading && (error || !geometry) && (
          <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-muted/50 px-6 text-center text-sm text-muted-foreground">
            {error ? "Не получилось загрузить график" : "Пока нет данных для графика за этот период"}
          </div>
        )}
        {!loading && geometry && (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className={cn("h-full w-full touch-none", up ? "text-gain" : "text-loss")}
            role="img"
            aria-label={`График цены, изменение за период ${periodPct != null ? formatPct(periodPct) : ""}`}
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={() => setHover(null)}
          >
            <defs>
              <linearGradient id={`fill-${secid}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.18" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={geometry.area} fill={`url(#fill-${secid})`} />
            <path
              d={geometry.line}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
            {hover != null && (
              <line
                x1={geometry.xy[hover].x}
                x2={geometry.xy[hover].x}
                y1={0}
                y2={H}
                className="stroke-muted-foreground"
                strokeWidth="1"
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
        )}
      </div>

      <div role="tablist" aria-label="Период графика" className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1">
        {TABS.map((t) => (
          <button
            key={t.tf}
            type="button"
            role="tab"
            aria-selected={tf === t.tf}
            onClick={() => {
              setHover(null);
              setTf(t.tf);
            }}
            className={cn(
              "rounded-lg py-1.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              tf === t.tf ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}
