"use client";

import { useState } from "react";
import { IconChevronDown, IconChevronUp, IconQuestion } from "@/components/icons";
import { INDICATOR_GROUPS, type IndicatorKey } from "@/content/indicator-hints";
import { cn } from "@/lib/utils";

/** «Финансовые показатели»: 6 главных, по кнопке — все с подсказками (макеты 2.1 и 2.1.1). */
export function IndicatorsCard({ values, asOf }: { values: Record<IndicatorKey, string>; asOf: string | null }) {
  const [all, setAll] = useState(false);
  const [hint, setHint] = useState<IndicatorKey | null>(null);
  const tops = INDICATOR_GROUPS.flatMap((g) => g.items)
    .filter((i) => i.top > 0)
    .sort((a, b) => a.top - b.top);

  return (
    <div className="rounded-[20px] bg-white px-4 pt-4 pb-1">
      <h2 className="m-0 mb-1 text-lg font-bold">Финансовые показатели</h2>
      {asOf && <p className="m-0 text-[13px] text-t2">Отчётность: данные на {asOf}</p>}
      {!all ? (
        <div className="grid grid-cols-2 gap-x-4">
          {tops.map((i) => (
            <div key={i.key} className="flex flex-col gap-0.5 py-3">
              <span className="text-[13px] text-t2">{i.label}</span>
              <span className="text-base font-semibold">{values[i.key]}</span>
            </div>
          ))}
        </div>
      ) : (
        INDICATOR_GROUPS.map((g) => (
          <div key={g.title}>
            <div className="pt-[18px] pb-1.5 text-[13px] font-bold text-t2">{g.title}</div>
            {g.items.map((i) => (
              <div key={i.key} className="border-t border-line py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center text-sm">
                    {i.label}
                    <button
                      type="button"
                      onClick={() => setHint((h) => (h === i.key ? null : i.key))}
                      aria-expanded={hint === i.key}
                      aria-label={`Что такое ${i.label}`}
                      className={cn("-my-1.5 inline-flex size-7 items-center justify-center", hint === i.key ? "text-brand" : "text-t3")}
                    >
                      <IconQuestion size={16} />
                    </button>
                  </span>
                  <span className="text-right text-[15px] font-semibold">{values[i.key]}</span>
                </div>
                {hint === i.key && (
                  <div role="note" className="mt-2 rounded-xl bg-page px-3 py-2.5 text-[13px] leading-[1.4]">
                    {i.hint}
                  </div>
                )}
              </div>
            ))}
          </div>
        ))
      )}
      <button
        type="button"
        onClick={() => {
          setAll((a) => !a);
          setHint(null);
        }}
        aria-expanded={all}
        className="mt-1 flex h-12 w-full items-center justify-center gap-1.5 border-t border-line text-[15px] font-semibold text-brand"
      >
        {all ? "Свернуть" : "Все показатели"}
        {all ? <IconChevronUp size={18} /> : <IconChevronDown size={18} />}
      </button>
    </div>
  );
}
