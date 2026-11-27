// Общие блоки экранов Портфеля по макетам design/* (размеры, радиусы и цвета — из макетов).

import Link from "next/link";
import { IconBack, IconLock } from "@/components/icons";
import { InstrumentAvatar } from "@/components/market/instrument-avatar";
import { cn } from "@/lib/utils";

/** Круглая белая кнопка 44×44 (назад, избранное, поиск). */
export const roundButton =
  "flex size-11 shrink-0 items-center justify-center rounded-full bg-white outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function BackButton({ href }: { href: string }) {
  return (
    <Link href={href} aria-label="Назад" className={roundButton}>
      <IconBack />
    </Link>
  );
}

/** Заголовок вложенного экрана: «‹ Операции» (28px, жирный). */
export function ScreenHeader({ back, title, action }: { back: string; title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 pt-2">
      <BackButton href={back} />
      <h1 className="m-0 flex-1 text-[28px] font-bold">{title}</h1>
      {action}
    </div>
  );
}

/** Белая карточка-список со скруглением 20. */
export function ListCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("overflow-hidden rounded-[20px] bg-white", className)}>{children}</div>;
}

/** Заголовок раздела: «Акции», «Сегодня, 24 ноября». */
export function SectionTitle({ children, size = "lg" }: { children: React.ReactNode; size?: "lg" | "day" }) {
  return size === "lg" ? (
    <h2 className="m-0 px-1 text-xl font-bold">{children}</h2>
  ) : (
    <h2 className="m-0 mx-1 text-sm font-semibold">{children}</h2>
  );
}

/** Строка бумаги: логотип, название и подпись слева, цена и изменение справа. */
export function SecurityRow({
  href,
  secid,
  name,
  sub,
  right,
  rightSub,
  rightSubClass,
  divider,
}: {
  href: string;
  secid: string;
  name: string;
  sub: React.ReactNode;
  right: React.ReactNode;
  rightSub?: React.ReactNode;
  rightSubClass?: string;
  divider?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-16 items-center gap-3 px-4 py-3 outline-none hover:bg-page/60 focus-visible:bg-page",
        divider && "border-t border-line",
      )}
    >
      <InstrumentAvatar secid={secid} name={name} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-semibold">{name}</span>
        <span className="truncate text-[13px] text-t2">{sub}</span>
      </div>
      <div className="flex flex-col items-end gap-0.5 text-right">
        <span className="text-[15px] font-semibold whitespace-nowrap">{right}</span>
        {rightSub != null && (
          <span className={cn("text-[13px] font-medium whitespace-nowrap", rightSubClass)}>{rightSub}</span>
        )}
      </div>
    </Link>
  );
}

/** Цвет изменения: рост — зелёный, падение — красный, ноль — серый. */
export function toneClass(n: number | null | undefined) {
  return n == null || n === 0 ? "text-t2" : n > 0 ? "text-pos" : "text-neg";
}

/** Пустое состояние в белой карточке («Нет активных заявок»). */
export function EmptyCard({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-[20px] bg-white px-4 py-8 text-center">
      <span className="text-[17px] font-bold">{title}</span>
      {text && <span className="text-sm text-t2">{text}</span>}
      {children}
    </div>
  );
}

/**
 * Классы бумаг в свитчере (порядок — как в макете «5 · Избранное»).
 * Акции открыты всегда, остальные открывает пройденный урок по теме (AssetClassUnlock).
 */
export const ASSET_CLASSES = [
  { id: "BOND", label: "Облигации", types: ["BOND"], forms: ["облигация", "облигации", "облигаций"] },
  { id: "STOCK", label: "Акции", types: ["STOCK"], forms: ["акция", "акции", "акций"] },
  { id: "FUTURE", label: "Фьючерсы", types: ["FUTURE"], forms: ["фьючерс", "фьючерса", "фьючерсов"] },
  { id: "CURRENCY", label: "Валюта и металлы", types: ["CURRENCY", "METAL"], forms: ["инструмент", "инструмента", "инструментов"] },
] as const;
export type AssetClassId = (typeof ASSET_CLASSES)[number]["id"];

/** unlockHint — чем открывается закрытый класс: «после урока «…»» или «после финального теста блока «…»». */
export type ClassAccess = { unlocked: string[]; unlockHint: Partial<Record<string, string>> };

export function ClassChips({
  access,
  selected,
  onSelect,
  extra,
}: {
  access: ClassAccess;
  selected: AssetClassId;
  onSelect: (id: AssetClassId) => void;
  extra?: { label: string }[];
}) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Класс бумаг">
      {ASSET_CLASSES.map((c) => {
        const open = access.unlocked.includes(c.id);
        const hint = access.unlockHint[c.id];
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={selected === c.id}
            disabled={!open}
            title={open ? undefined : hint ? `Откроется ${hint}` : "Скоро"}
            onClick={() => onSelect(c.id)}
            className={cn(
              "flex h-9 flex-none items-center gap-1 rounded-[18px] px-3.5 text-sm font-medium whitespace-nowrap",
              selected === c.id ? "bg-ink text-white" : open ? "bg-white text-ink" : "bg-white text-t3",
            )}
          >
            {!open && <IconLock size={14} />}
            {c.label}
          </button>
        );
      })}
      {(extra ?? []).map((e) => (
        <button
          key={e.label}
          type="button"
          disabled
          title="Скоро"
          className="h-9 flex-none rounded-[18px] bg-white px-3.5 text-sm font-medium whitespace-nowrap text-t3"
        >
          {e.label}
        </button>
      ))}
    </div>
  );
}
