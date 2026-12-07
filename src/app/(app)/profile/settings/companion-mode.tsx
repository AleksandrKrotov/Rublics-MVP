"use client";

// «Помощник: показывать / тише / скрыть» — режим персонажа-помощника на этом устройстве (cookie, src/lib/character/companion.ts).
import { useCompanionMode } from "@/components/character/companion";
import { COMPANION_MODES, writeMode } from "@/lib/character/companion";
import { cn } from "@/lib/utils";

export function CompanionModePicker() {
  const mode = useCompanionMode();
  const hint = COMPANION_MODES.find((m) => m.id === mode)?.hint;
  return (
    <div className="flex flex-col gap-2.5 px-4 py-3.5">
      <div className="flex flex-col gap-0.5">
        <span className="text-[15px] font-semibold" id="companion-mode-title">
          Помощник
        </span>
        <span className="text-[13px] leading-[1.35] text-t2">Твой персонаж реагирует на покупки, ответы в тестах и награды. {hint}.</span>
      </div>
      <div role="radiogroup" aria-labelledby="companion-mode-title" className="flex gap-1 rounded-[14px] bg-page p-1" data-testid="companion-mode">
        {COMPANION_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            onClick={() => {
              writeMode(m.id);
            }}
            className={cn(
              "h-9 flex-1 rounded-[10px] text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
              mode === m.id ? "bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,.1)]" : "text-t2",
            )}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
}
