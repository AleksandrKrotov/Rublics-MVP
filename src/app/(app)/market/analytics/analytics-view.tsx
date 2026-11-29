"use client";

// Экран «3 · Аналитика» — размеры, радиусы и цвета из макета design/3 · Аналитика.

import { useState } from "react";
import { IconChevronDown, IconChevronUp } from "@/components/icons";
import { InstrumentAvatar } from "@/components/market/instrument-avatar";
import { formatDateMsk, formatPct1, formatRub } from "@/lib/format";
import { mskDayStart } from "@/lib/market/time";
import type { Analytics } from "@/lib/portfolio/analytics";
import {
  ANALYTICS_PERIODS,
  chartPoints,
  conicStops,
  sharePct,
  STRUCTURE_MODES,
  structureExplainer,
  type AnalyticsPeriod,
  type StructureItem,
  type StructureMode,
} from "@/lib/portfolio/analytics-math";
import { StaleDataNotice } from "@/components/market/stale-notice";
import { cn } from "@/lib/utils";

// Палитра диаграммы — из макета
const R = "#e9110b";
const B = "#3b82f6";
const G = "#22c55e";
const V = "#522c80";
const K = "#000000";
const Y = "#a3a3a3";
const L = "#c4b5d9";
const PALETTE = [R, B, G, V, K, Y];
const CLASS_COLORS: Record<string, string> = { Акции: R, Облигации: B, Фьючерсы: V, "Валюта и металлы": K };

function colorsFor(mode: StructureMode, items: StructureItem[]) {
  let i = 0;
  return items.map((it) => {
    if (it.cash) return mode === "assets" ? G : L;
    if (mode === "assets") return CLASS_COLORS[it.label] ?? PALETTE[i++ % PALETTE.length];
    return PALETTE[i++ % PALETTE.length];
  });
}

const chip = "h-8 flex-none rounded-2xl px-3 text-[13px] font-semibold whitespace-nowrap";
const met = "flex flex-col gap-1 rounded-2xl bg-page p-3";
const kv = "flex items-center justify-between gap-3 border-t border-line py-3 text-[15px]";
const btnw = "flex h-12 items-center justify-center gap-1.5 rounded-2xl bg-page text-[15px] font-semibold";

function Chips<T extends string>({ items, value, onChange, label }: { items: readonly { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4" role="group" aria-label={label}>
      {items.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={t.id === value}
          onClick={() => onChange(t.id)}
          className={cn(chip, t.id === value ? "bg-ink text-white" : "bg-page")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ open, onClick, closed }: { open: boolean; onClick: () => void; closed: string }) {
  const Icon = open ? IconChevronUp : IconChevronDown;
  return (
    <button type="button" className={btnw} onClick={onClick} aria-expanded={open}>
      {open ? "Свернуть" : closed}
      <Icon size={18} />
    </button>
  );
}

export function AnalyticsView({ data }: { data: Analytics }) {
  const [tf, setTf] = useState<AnalyticsPeriod>("12m");
  const [mode, setMode] = useState<StructureMode>("assets");
  const [showAll, setShowAll] = useState(false);
  const [showPay, setShowPay] = useState(false);

  const p = data.periods[tf];
  const up = p.income >= 0;
  const tone = p.income === 0 ? "text-t2" : up ? "text-pos" : "text-neg";
  const { line, area } = chartPoints(p.points, 329, 134, 8);
  const incLine = `${formatRub(p.income, { decimals: 0, signed: true })}${p.pct != null ? ` · ${formatPct1(p.pct)}` : ""}`;
  const divBig = p.dividends >= p.coupons;

  const items = data.structure[mode];
  const colors = colorsFor(mode, items);
  const stops = conicStops(items.map((it) => it.share), colors);
  const top = [...items].sort((a, b) => b.share - a.share)[0];
  const modeLabel = STRUCTURE_MODES.find((m) => m.id === mode)!.label;
  const maxBar = Math.max(...data.upcoming.months.map((m) => m.amount), 0);

  return (
    <>
      <div className="flex flex-col gap-4 rounded-3xl bg-white p-4">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-t2">Стоимость портфеля</span>
          <span className="text-[32px] leading-[1.1] font-bold" data-testid="analytics-total">
            {formatRub(data.total, { decimals: 0 })}
          </span>
          <span className={cn("text-sm font-semibold", tone)}>{incLine}</span>
          {data.anyStale && <StaleDataNotice syncedAt={data.lastSyncedAt} className="mt-1" />}
        </div>
        <svg
          viewBox="0 0 329 150"
          width="100%"
          height="150"
          role="img"
          aria-label="График стоимости портфеля за выбранный период"
          className="block overflow-visible"
        >
          <line x1="0" y1="149" x2="329" y2="149" stroke="#e4e4e0" strokeWidth="1" />
          <polygon points={area} fill={up ? G : R} fillOpacity="0.12" />
          <polyline points={line} fill="none" stroke={up ? G : R} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
        <Chips items={ANALYTICS_PERIODS} value={tf} onChange={setTf} label="Период" />
        <div className="grid grid-cols-2 gap-2">
          <div className={cn(met, "col-span-2")}>
            <span className="text-[13px] text-t2">Общий доход</span>
            <span className={cn("text-[22px] font-bold", tone)} data-testid="analytics-income">
              {formatRub(p.income, { decimals: 0, signed: true })}
            </span>
          </div>
          {data.hadFutures && (
            <div className={met} data-testid="analytics-futures">
              <span className="text-[13px] text-t2">Доход по фьючерсам</span>
              <span className={cn("text-[17px] font-bold", p.futures > 0 ? "text-pos" : p.futures < 0 ? "text-neg" : "")}>
                {formatRub(p.futures, { decimals: 0, signed: true })}
              </span>
            </div>
          )}
          <div className={cn(met, !data.hadFutures && "col-span-2")}>
            <span className="text-[13px] text-t2">{divBig ? "Дивиденды" : "Купоны"}</span>
            <span className="text-[17px] font-bold">{formatRub(divBig ? p.dividends : p.coupons, { decimals: 0, signed: true })}</span>
          </div>
        </div>
        {showAll && (
          <div className="-mt-2 flex flex-col" data-testid="analytics-breakdown">
            {p.rows.map((r) => (
              <div key={r.key} className={kv}>
                <span className="text-t2">{r.label}</span>
                <span className="text-right font-semibold">{formatRub(r.value, { decimals: "auto", signed: true })}</span>
              </div>
            ))}
            {p.flows !== 0 && (
              <div className={kv}>
                <span className="text-t2">Игровые пополнения — не доход</span>
                <span className="text-right font-semibold text-t2">{formatRub(p.flows, { decimals: "auto", signed: true })}</span>
              </div>
            )}
          </div>
        )}
        <Toggle open={showAll} onClick={() => setShowAll(!showAll)} closed="Посмотреть все" />
      </div>

      <div className="flex flex-col gap-4 rounded-3xl bg-white p-4">
        <div className="flex items-end justify-between">
          <div className="flex flex-col gap-1">
            <h2 className="m-0 text-xl font-bold">Будущие выплаты</h2>
            <span className="text-[13px] text-t2">Ближайшие 12 месяцев</span>
          </div>
          <span className="text-[22px] font-bold">{formatRub(data.upcoming.total, { decimals: 0 })}</span>
        </div>
        <div className="flex h-[120px] items-end gap-1" role="img" aria-label="Ожидаемые выплаты по месяцам">
          {data.upcoming.months.map((m, i) => (
            <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
              <div
                className="w-full max-w-[22px] rounded-[6px_6px_2px_2px]"
                style={{
                  height: m.amount > 0 ? Math.max(8, Math.round((m.amount / maxBar) * 80)) : 3,
                  background: m.amount > 0 ? R : "#e4e4e0",
                }}
              />
              <span className="text-xs font-medium">{m.label}</span>
            </div>
          ))}
        </div>
        {data.upcoming.items.length === 0 ? (
          <p className="m-0 text-center text-sm text-t2">Выплат пока нет</p>
        ) : (
          <>
            {showPay && (
              <div className="-mt-2 flex flex-col">
                {data.upcoming.items.map((x, i) => (
                  <div key={i} className={kv}>
                    <InstrumentAvatar secid={x.secid} name={x.name} />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate font-semibold">{x.name}</span>
                      <span className="text-[13px] text-t2">
                        {formatDateMsk(mskDayStart(x.dayKey))} · {x.type === "DIVIDEND" ? "дивиденды" : "купон"}
                      </span>
                    </div>
                    <span className="font-semibold text-pos">{formatRub(x.amount, { decimals: "auto", signed: true })}</span>
                  </div>
                ))}
              </div>
            )}
            <Toggle open={showPay} onClick={() => setShowPay(!showPay)} closed="Будущие выплаты" />
          </>
        )}
      </div>

      <div className="flex flex-col gap-4 rounded-3xl bg-white p-4">
        <h2 className="m-0 text-xl font-bold">Структура портфеля</h2>
        <Chips items={STRUCTURE_MODES} value={mode} onChange={setMode} label="Структура" />
        <div className="flex justify-center py-1">
          <div
            className="relative size-[200px] rounded-full"
            style={{ background: stops.length ? `conic-gradient(${stops.join(", ")})` : "#e4e4e0" }}
            role="img"
            aria-label="Круговая диаграмма структуры портфеля"
          >
            <div className="absolute inset-7 flex flex-col items-center justify-center gap-0.5 rounded-full bg-white text-center">
              <span className="text-xs font-medium text-t2">{modeLabel}</span>
              {top && (
                <>
                  <span className="text-[22px] font-bold">{sharePct(top.share, true)}</span>
                  <span className="max-w-[130px] truncate text-xs font-medium">{top.label}</span>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-col" data-testid="structure-legend">
          {items.map((it, i) => (
            <div key={it.key} className="flex items-center gap-2.5 py-2 text-[15px]">
              <i className="block size-3 flex-none rounded-[4px]" style={{ background: colors[i] }} />
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              <span className="font-semibold">{sharePct(it.share)}</span>
            </div>
          ))}
        </div>
        <p className="m-0 rounded-2xl bg-page p-3 text-sm leading-[1.45]">{structureExplainer(mode, items)}</p>
      </div>
    </>
  );
}
