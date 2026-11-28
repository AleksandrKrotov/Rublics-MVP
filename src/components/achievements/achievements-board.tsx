"use client";

// Сетка достижений с фильтрами по редкости и карточкой (макеты «8.1», «13.1», «13.5»).
// Фильтры: Все · Обычные · Редкие · Эпические · Легендарные; мемы — только во «Все».
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { updateShowcase } from "@/app/(app)/profile/achievements/actions";
import { achievementDate, RARITY, RARITY_FILTERS, sharePctText } from "@/components/achievements/meta";
import { AchievementBadge, TileFace, tileBorder, tileClass, tileView } from "@/components/achievements/tile";
import type { AchievementItem } from "@/lib/achievements/queries";
import type { AchievementRarity } from "@/generated/prisma/enums";
import { cn } from "@/lib/utils";

type Filter = "ALL" | AchievementRarity;

export function AchievementsBoard({
  items,
  showcaseSlots,
  initialCode,
  showSummary = false,
}: {
  items: AchievementItem[];
  showcaseSlots: number;
  initialCode?: string | null;
  /** Профиль: «Достижения N из M» и полоска. */
  showSummary?: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("ALL");
  const [open, setOpen] = useState<string | null>(items.some((a) => a.code === initialCode) ? initialCode! : null);
  const got = items.filter((a) => a.unlockedAt).length;
  const list = items.filter((a) => (filter === "ALL" ? true : a.rarity === filter));
  const selected = items.find((a) => a.code === open) ?? null;

  return (
    <div className="flex flex-col gap-4" data-testid="achievements-board">
      {showSummary && (
        <>
          <div className="flex items-center justify-between px-1">
            <span className="text-xl font-bold">Достижения</span>
            <span className="text-[15px] font-semibold" data-testid="achievements-count">
              {got} из {items.length}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-[3px] bg-hair" role="progressbar" aria-label="Получено достижений" aria-valuenow={got} aria-valuemax={items.length}>
            <i className="block h-full rounded-[3px] bg-violet" style={{ width: `${items.length ? (got / items.length) * 100 : 0}%` }} />
          </div>
        </>
      )}

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Редкость">
        {(["ALL", ...RARITY_FILTERS] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "h-9 flex-none rounded-[18px] px-3.5 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring",
              filter === f ? "bg-ink text-white" : "bg-white",
            )}
          >
            {f === "ALL" ? "Все" : RARITY[f].filter}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="rounded-[20px] bg-white p-4 text-sm text-t2">Таких достижений пока нет.</p>
      ) : (
        <div className="grid grid-cols-3 gap-2" data-testid="achievements-grid">
          {list.map((a) => {
            const v = tileView(a);
            return (
              <button
                key={a.code}
                type="button"
                className={tileClass}
                style={tileBorder(a)}
                data-testid={`achievement-${a.code}`}
                data-got={v.got ? "1" : "0"}
                aria-label={`${v.name}, ${v.got ? "получено" : v.secret ? "скрытое" : v.sub}`}
                onClick={() => setOpen(a.code)}
              >
                <TileFace a={a} />
              </button>
            );
          })}
        </div>
      )}
      {showSummary && (
        <span className="px-1 text-[13px] leading-[1.4] text-t2">
          Закрытые достижения серые, скрытые показаны как «???». Нажми на плитку, чтобы увидеть условие, дату и долю игроков, которые его получили.
        </span>
      )}

      {selected && <AchievementSheet a={selected} showcaseSlots={showcaseSlots} onClose={() => setOpen(null)} />}
    </div>
  );
}

const ICON_CHECK = "M5 12.5l4.5 4.5L19 7.5";
const ICON_USER = "M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c0-4 3.6-6 8-6s8 2 8 6";
const ICON_STAR = "M12 3.5l2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9.9l6-.9z";
const ICON_SHARE = "M12 15V4M8 8l4-4 4 4M5 12v7h14v-7";

function Row({ icon, color, children, sep }: { icon: string; color: string; children: React.ReactNode; sep?: boolean }) {
  return (
    <div className={cn("flex min-h-12 items-center gap-3 px-3.5 py-2.5", sep && "border-t border-line")}>
      <svg viewBox="0 0 24 24" className="ic size-5" style={{ color }} aria-hidden>
        <path d={icon} />
      </svg>
      <span className="flex-1 text-sm font-medium">{children}</span>
    </div>
  );
}

/** Карточка достижения — макет «13.5»: условие, дата, доля игроков, витрина. */
function AchievementSheet({ a, showcaseSlots, onClose }: { a: AchievementItem; showcaseSlots: number; onClose: () => void }) {
  const v = tileView(a);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pick = (slot: number | null) =>
    start(async () => {
      const res = await updateShowcase({ code: a.code, slot });
      setNote(res.ok ? (slot ? `Стоит в витрине, слот ${slot}` : "Убрано из витрины") : res.error);
      if (res.ok) router.refresh();
    });

  const share = async () => {
    const text = `Новое достижение в Рубликс: «${a.title}»`;
    try {
      if (navigator.share) await navigator.share({ title: "Рубликс", text });
      else {
        await navigator.clipboard.writeText(text);
        setNote("Текст скопирован");
      }
    } catch {
      // Игрок закрыл окно «Поделиться» — ничего не делаем
    }
  };

  const pct = a.target ? Math.min(100, (a.progress / a.target) * 100) : 0;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" data-testid="achievement-sheet">
      <button type="button" aria-label="Закрыть" tabIndex={-1} className="absolute inset-0 bg-black/45" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="achievement-title"
        className="relative flex max-h-[92dvh] w-full max-w-[480px] flex-col items-center gap-3 overflow-y-auto rounded-t-3xl bg-white px-4 pt-3 pb-8 text-center"
      >
        <span className="h-1 w-10 rounded-sm bg-[#d4d4cf]" aria-hidden />
        <span className="mt-3">
          <AchievementBadge icon={v.icon} got={v.got} rarity={v.rarity} size={88} />
        </span>
        <span className="mt-1.5 flex h-6 items-center rounded-xl px-2.5 text-xs font-bold" style={{ background: v.rarity.chipBg, color: v.rarity.chipFg }}>
          {v.rarity.label}
        </span>
        <h2 id="achievement-title" className="text-[22px] font-bold">
          {v.name}
        </h2>
        <p className="text-[15px] leading-[1.45] text-t2">{v.secret ? "Скрытое достижение. Условие откроется, когда получишь его." : a.description}</p>

        <div className="flex w-full flex-col rounded-2xl bg-page text-left">
          {v.got ? (
            <Row icon={ICON_CHECK} color="#15803d">
              Получено {achievementDate(a.unlockedAt!)}
            </Row>
          ) : a.target && !v.secret ? (
            <div className="flex flex-col gap-1.5 px-3.5 py-3">
              <div className="h-1.5 overflow-hidden rounded-[3px] bg-hair" role="progressbar" aria-label="Прогресс" aria-valuenow={a.progress} aria-valuemax={a.target}>
                <i className="block h-full rounded-[3px] bg-brand" style={{ width: `${pct}%` }} />
              </div>
              <span className="text-sm font-medium">
                Прогресс: {a.progress}/{a.target}
              </span>
            </div>
          ) : (
            <Row icon={ICON_STAR} color="#6b6b6b">
              Ещё не получено
            </Row>
          )}
          <Row icon={ICON_USER} color="#522c80" sep>
            <span data-testid="achievement-share">{sharePctText(a.sharePct)}</span>
          </Row>
          {v.got && a.showcaseSlot && (
            <Row icon={ICON_STAR} color="#e6a800" sep>
              В витрине, слот {a.showcaseSlot}
            </Row>
          )}
        </div>

        {v.got && (
          <div className="flex w-full flex-col gap-2 rounded-2xl bg-page p-3 text-left" data-testid="showcase-picker">
            <span className="text-sm font-semibold">Витрина в профиле</span>
            <div className="flex gap-2">
              {Array.from({ length: showcaseSlots }, (_, i) => i + 1).map((slot) => (
                <button
                  key={slot}
                  type="button"
                  disabled={pending}
                  aria-pressed={a.showcaseSlot === slot}
                  onClick={() => pick(slot)}
                  className={cn(
                    "h-10 flex-1 rounded-xl text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                    a.showcaseSlot === slot ? "bg-ink text-white" : "bg-white",
                  )}
                >
                  Слот {slot}
                </button>
              ))}
            </div>
            {a.showcaseSlot && (
              <button type="button" disabled={pending} onClick={() => pick(null)} className="h-10 rounded-xl bg-white text-sm font-semibold text-t2 disabled:opacity-60">
                Убрать из витрины
              </button>
            )}
          </div>
        )}
        {note && (
          <span role="status" className="text-[13px] text-t2">
            {note}
          </span>
        )}

        {v.got && a.reviewHref && (
          <Link href={a.reviewHref} className="flex h-[52px] w-full items-center justify-center rounded-2xl bg-violet text-[15px] font-semibold text-white">
            Разобрать ошибки
          </Link>
        )}
        {v.got && (
          <button type="button" onClick={share} className="flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-ink text-[15px] font-semibold text-white">
            <svg viewBox="0 0 24 24" className="ic size-5" aria-hidden>
              <path d={ICON_SHARE} />
            </svg>
            Поделиться
          </button>
        )}
        <button ref={closeRef} type="button" onClick={onClose} className="flex h-[52px] w-full items-center justify-center rounded-2xl bg-page text-[15px] font-semibold">
          Закрыть
        </button>
      </div>
    </div>
  );
}
