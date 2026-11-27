// Рисунки урока (пометки «Визуал» методиста): простые карточки, столбики и линии по данным из visuals/<урок>.json.
// hero — красная карточка в начале урока (как обложки в макетах). Без картинок и внешних ресурсов.

import type { Visual } from "@/lib/learning/content";
import { cn } from "@/lib/utils";

type Tone = "red" | "green" | "violet" | "gray" | "ink" | undefined;

const TONE: Record<NonNullable<Tone>, string> = { red: "#e9110b", green: "#22c55e", violet: "#522c80", gray: "#c9c9c4", ink: "#000000" };

/** Цвет на белой карточке; на красной (hero) всё белое, выделенное — тёмное. */
function color(tone: Tone, hero: boolean, fallback = "#000000") {
  if (hero) return tone ? (tone === "red" ? "#ffffff" : "#000000") : "rgba(255,255,255,.75)";
  return tone ? TONE[tone] : fallback;
}

const ICONS: Record<string, React.ReactNode> = {
  wallet: <path d="M4 7h14a2 2 0 012 2v9a2 2 0 01-2 2H5a1 1 0 01-1-1V7zm0 0l11-3v3M16 13.5h.01" />,
  tag: <path d="M3 12V4h8l9 9-8 8-9-9zM7.5 7.5h.01" />,
  piggy: <path d="M5 11a7 6 0 0113-2l2-1v4l-1 1a7 7 0 01-3 4v3h-3v-2h-3v2H7v-3a6 6 0 01-2-6zM15 10h.01" />,
  bread: <path d="M5 10a7 4 0 0114 0v9H5v-9zM9 13v3M15 13v3" />,
  bus: <path d="M6 4h12a1 1 0 011 1v12H5V5a1 1 0 011-1zM5 11h14M8 20v-3M16 20v-3M8 14h.01M16 14h.01" />,
  shoe: <path d="M3 17v-6l5 1 3-4 4 5 6 2v2H3zM3 17h18" />,
  film: <path d="M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4" />,
  calendar: <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />,
  chart: <path d="M4 20h16M7 16v-5M12 16V6M17 16v-8" />,
  user: <path d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0" />,
};

function Frame({ v, children }: { v: Visual; children: React.ReactNode }) {
  const hero = Boolean(v.hero);
  return (
    <figure className={cn("m-0 flex flex-col gap-3 text-base leading-normal", hero ? "rounded-3xl bg-brand px-4 pt-5 pb-4 text-white" : "rounded-[20px] bg-white p-4")}>
      {v.title && <span className={cn("text-[15px] font-bold", hero ? "text-white" : "text-ink")}>{v.title}</span>}
      {children}
      {(v.caption || v.note) && (
        <figcaption className="flex flex-col gap-1">
          {v.caption && <span className={cn("text-[14px] leading-snug", hero ? "text-white" : "text-ink")}>{v.caption}</span>}
          {v.note && <span className={cn("text-[12px]", hero ? "text-white/80" : "text-t2")}>{v.note}</span>}
        </figcaption>
      )}
    </figure>
  );
}

function Bars({ v }: { v: Extract<Visual, { type: "bars" }> }) {
  const hero = Boolean(v.hero);
  const max = Math.max(...v.items.map((i) => i.value), v.baseline?.value ?? 0);
  const H = 140;
  return (
    <div className="relative flex items-end gap-3 pt-6" style={{ height: H + 64 }} role="img" aria-label={v.items.map((i) => `${i.label}: ${i.display}`).join("; ")}>
      {v.baseline && (
        <div className="pointer-events-none absolute inset-x-0 z-10" style={{ bottom: 40 + (v.baseline.value / max) * H }}>
          <div className={cn("border-t-2 border-dashed", hero ? "border-white/80" : "border-ink/40")} />
          <span className={cn("absolute -top-5 right-0 text-[11px] font-semibold", hero ? "text-white" : "text-t2")}>{v.baseline.label}</span>
        </div>
      )}
      {v.items.map((it, k) => (
        <div key={k} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5" aria-hidden>
          <span className="text-[13px] font-bold whitespace-nowrap">{it.display}</span>
          <div className="w-full max-w-[72px] rounded-t-xl" style={{ height: Math.max(6, (it.value / max) * H), background: color(it.tone, hero, "#cfcfca") }} />
          <span className={cn("h-8 text-center text-[11px] leading-tight", hero ? "text-white" : "text-t2")}>
            {it.label}
            {it.sub && <span className="block opacity-80">{it.sub}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

function Change({ v }: { v: Extract<Visual, { type: "change" }> }) {
  const hero = Boolean(v.hero);
  return (
    <div className="flex flex-col gap-2">
      {v.items.map((it, k) => (
        <div key={k} className={cn("flex items-center gap-3 rounded-2xl px-3 py-2.5", hero ? "bg-white/15" : "bg-page")}>
          <span className="min-w-0 flex-1 text-[14px] font-medium">{it.label}</span>
          <span className="text-[15px] font-semibold opacity-80">{it.from}</span>
          <span aria-hidden>→</span>
          <span className="text-[17px] font-bold" style={!hero && it.tone ? { color: TONE[it.tone] } : undefined}>
            {it.to}
          </span>
        </div>
      ))}
    </div>
  );
}

function Cards({ v }: { v: Extract<Visual, { type: "cards" }> }) {
  const hero = Boolean(v.hero);
  return (
    <div className="flex flex-col gap-2">
      {v.badge && <span className="self-start rounded-full bg-[#fce2e1] px-3 py-1 text-[13px] font-bold text-brand">{v.badge}</span>}
      <div className={cn("grid gap-2", v.items.length === 4 ? "grid-cols-2" : v.items.length >= 5 ? "grid-cols-5" : "grid-cols-3")}>
        {v.items.map((it, k) => (
          <div
            key={k}
            className={cn("flex flex-col items-center gap-1.5 rounded-2xl px-2 py-3 text-center", hero ? "bg-white/15" : "bg-page")}
            style={it.tone ? { boxShadow: `inset 0 0 0 2px ${TONE[it.tone]}` } : undefined}
          >
            {it.icon && ICONS[it.icon] && (
              <svg className="ic" width={24} height={24} viewBox="0 0 24 24" aria-hidden style={it.tone ? { color: TONE[it.tone] } : undefined}>
                {ICONS[it.icon]}
              </svg>
            )}
            <span className="text-[13px] leading-tight font-bold">{it.title}</span>
            {it.text && <span className={cn("text-[11px] leading-tight", hero ? "text-white/80" : "text-t2")}>{it.text}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Flow({ v }: { v: Extract<Visual, { type: "flow" }> }) {
  const hero = Boolean(v.hero);
  return (
    <div className="flex flex-col gap-2">
      {v.center && <span className={cn("rounded-2xl px-3 py-2 text-center text-[13px] font-semibold", hero ? "bg-white/15" : "bg-violet-soft text-violet")}>{v.center}</span>}
      <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0">
        {v.items.map((it, k) => (
          <li key={k} className="flex items-center gap-1.5">
            <span
              className={cn("flex flex-col rounded-2xl px-3 py-2", hero ? "bg-white/15" : "bg-page")}
              style={it.tone && !hero ? { boxShadow: `inset 0 0 0 2px ${TONE[it.tone]}` } : undefined}
            >
              <span className="text-[13px] leading-tight font-bold">{it.title}</span>
              {it.text && <span className={cn("max-w-[160px] text-[11px] leading-tight", hero ? "text-white/80" : "text-t2")}>{it.text}</span>}
            </span>
            {(k < v.items.length - 1 || v.cycle) && (
              <span aria-hidden className={cn("text-[15px] font-bold", hero ? "text-white" : "text-t3")}>
                {k < v.items.length - 1 ? "→" : "↺"}
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Compare({ v }: { v: Extract<Visual, { type: "compare" }> }) {
  const hero = Boolean(v.hero);
  return (
    <div className="flex items-stretch gap-2">
      {v.columns.map((c, k) => (
        <div key={k} className="contents">
          {k === 1 && v.middle && <span className={cn("flex items-center text-center text-[11px] font-semibold", hero ? "text-white" : "text-t2")}>{v.middle}</span>}
          <div className={cn("flex flex-1 flex-col gap-1.5 rounded-2xl p-3", hero ? "bg-white/15" : "bg-page")}>
            <span className="text-[13px] font-bold" style={!hero && c.tone ? { color: c.tone === "gray" ? "#757575" : TONE[c.tone] } : undefined}>
              {c.title}
            </span>
            {c.items.map((it, j) => (
              <span key={j} className="text-[13px] leading-snug">
                {it}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Lines({ v }: { v: Extract<Visual, { type: "lines" }> }) {
  const hero = Boolean(v.hero);
  const all = v.series.flatMap((s) => s.values);
  const min = Math.min(...all);
  const max = Math.max(...all);
  const W = 320;
  const H = 120;
  const n = Math.max(...v.series.map((s) => s.values.length));
  const x = (i: number) => 8 + (i / (n - 1)) * (W - 16);
  const y = (val: number) => H - 8 - ((val - min) / (max - min || 1)) * (H - 16);
  return (
    <div className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={v.series.map((s) => s.name).join(", ")}>
        {v.series.map((s, k) => (
          <polyline
            key={k}
            points={s.values.map((val, i) => `${x(i).toFixed(1)},${y(val).toFixed(1)}`).join(" ")}
            fill="none"
            stroke={color(s.tone, hero, "#522c80")}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </svg>
      {v.labels.some(Boolean) && (
        <div className={cn("flex justify-between text-[11px]", hero ? "text-white/80" : "text-t2")} aria-hidden>
          {v.labels.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-3 text-[12px]">
        {v.series.map((s, k) => (
          <span key={k} className="flex items-center gap-1.5">
            <i className="inline-block size-2.5 rounded-full" style={{ background: color(s.tone, hero, "#522c80") }} />
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

function Scatter({ v }: { v: Extract<Visual, { type: "scatter" }> }) {
  const W = 320;
  const H = 180;
  const px = (t: number) => 28 + t * (W - 44);
  const py = (t: number) => H - 24 - t * (H - 40);
  const fg = v.hero ? "#ffffff" : "#000000";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`${v.y} растёт вместе с риском: ${v.points.map((p) => p.label).join(", ")}`}>
      <path d={`M28 8V${H - 24}H${W - 8}`} fill="none" stroke={fg} strokeOpacity={0.7} strokeWidth={2} />
      <text x={W - 8} y={H - 6} textAnchor="end" fontSize={11} fill={fg}>
        {v.x} →
      </text>
      <text x={10} y={12} fontSize={11} fill={fg} transform={`rotate(-90 10 12)`} textAnchor="end">
        {v.y} →
      </text>
      {v.zone && (
        <g>
          <ellipse cx={px(v.zone.x)} cy={py(v.zone.y)} rx={54} ry={22} fill={fg} fillOpacity={0.12} stroke={fg} strokeDasharray="4 4" strokeOpacity={0.6} />
          <text x={px(v.zone.x)} y={py(v.zone.y) + 4} textAnchor="middle" fontSize={9.5} fontWeight={600} fill={fg}>
            {v.zone.label.length > 26 ? (
              <>
                <tspan x={px(v.zone.x)} dy={-6}>{v.zone.label.split(" ").slice(0, 2).join(" ")}</tspan>
                <tspan x={px(v.zone.x)} dy={12}>{v.zone.label.split(" ").slice(2).join(" ")}</tspan>
              </>
            ) : (
              v.zone.label
            )}
          </text>
        </g>
      )}
      {v.points.map((p, k) => (
        <g key={k}>
          <circle cx={px(p.x)} cy={py(p.y)} r={6} fill={fg} />
          <text x={px(p.x) + (p.x > 0.75 ? -10 : 10)} y={py(p.y) + 4} textAnchor={p.x > 0.75 ? "end" : "start"} fontSize={11} fontWeight={600} fill={fg}>
            {p.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function LessonVisual({ visual }: { visual: Visual }) {
  const body = (() => {
    switch (visual.type) {
      case "bars":
        return <Bars v={visual} />;
      case "change":
        return <Change v={visual} />;
      case "cards":
        return <Cards v={visual} />;
      case "flow":
        return <Flow v={visual} />;
      case "compare":
        return <Compare v={visual} />;
      case "lines":
        return <Lines v={visual} />;
      case "scatter":
        return <Scatter v={visual} />;
    }
  })();
  return <Frame v={visual}>{body}</Frame>;
}
