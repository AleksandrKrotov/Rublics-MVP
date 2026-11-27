// Общие элементы экранов обучения (стиль макетов «8 · Обучение», «9 · Экзамен», «10 · Челлендж»):
// круглая кнопка «Закрыть», красные метки XP, нижняя панель с главной кнопкой, полоска прогресса.

import Link from "next/link";
import { IconClose } from "@/components/icons";
import { roundButton } from "@/components/market/ui";
import { cn } from "@/lib/utils";

export function CloseLink({ href = "/learn", label = "Закрыть" }: { href?: string; label?: string }) {
  return (
    <Link href={href} aria-label={label} className={roundButton}>
      <IconClose />
    </Link>
  );
}

export function XpChip({ children, tone = "red" }: { children: React.ReactNode; tone?: "red" | "violet" | "white" }) {
  return (
    <span
      className={cn(
        "flex h-8 items-center rounded-2xl px-3 text-[13px] font-bold whitespace-nowrap",
        tone === "red" && "bg-[#fce2e1] text-brand",
        tone === "violet" && "bg-violet-soft text-violet",
        tone === "white" && "bg-white text-ink",
      )}
    >
      {children}
    </span>
  );
}

/** Полоска из сегментов: пройдено — красным, текущий — светло-красным. */
export function Segments({ total, done, current }: { total: number; done: number; current?: boolean }) {
  return (
    <div className="flex gap-1" aria-hidden>
      {Array.from({ length: total }, (_, k) => (
        <i key={k} className={cn("h-1 flex-1 rounded-sm", k < done ? "bg-brand" : k === done && current ? "bg-[#f4908c]" : "bg-tabline")} />
      ))}
    </div>
  );
}

/** Нижняя панель с главной кнопкой (белая, над краем экрана). Место под неё оставляет сама. */
export function BottomBar({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="h-24" aria-hidden />
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-hair bg-white">
        <div className="mx-auto flex max-w-md flex-col gap-2 px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </>
  );
}

export const primaryBtn =
  "flex h-14 w-full items-center justify-center rounded-[18px] bg-brand text-base font-bold text-white outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:bg-hair disabled:text-t2";
export const secondaryBtn =
  "flex h-14 w-full items-center justify-center rounded-[18px] bg-page text-base font-bold text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const whiteBtn =
  "flex h-14 w-full items-center justify-center rounded-[18px] bg-white text-base font-bold text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Подпись на экранах уроков и тестов. */
export function Disclaimer() {
  return <p className="m-0 text-center text-[12px] text-t2">Обучение, не инвестиционная рекомендация</p>;
}
