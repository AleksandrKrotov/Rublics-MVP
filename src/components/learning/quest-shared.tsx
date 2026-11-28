"use client";

// Общее для квестов: обложка (макет «10 · Челлендж — правила»), буквы вариантов, отправка итога, награда.

import Link from "next/link";
import { BottomBar, CloseLink, XpChip, primaryBtn } from "@/components/learning/ui";
import { cn } from "@/lib/utils";
import { announceAchievements } from "@/lib/achievement-events";

export const LETTERS = ["А", "Б", "В", "Г"];

export type QuestFinish = {
  best: number;
  total: number;
  xp: number;
  alreadyRewarded: boolean;
  levelUps: { level: number; title: string; frame: string | null; rubliks: number }[];
  level: { level: number; levelXp: number; levelNeed: number | null };
};

export async function finishQuest(slug: string, picks: number[]): Promise<QuestFinish> {
  const res = await fetch(`/api/learning/quests/${encodeURIComponent(slug)}/finish`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ picks }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message ?? "Не получилось сохранить результат. Попробуй ещё раз.");
  announceAchievements();
  return data as QuestFinish;
}

export function QuestCover({
  badge,
  caption,
  title,
  paragraphs,
  chips,
  note,
  onStart,
  art,
}: {
  badge: string;
  caption?: string;
  title: string;
  paragraphs: string[];
  chips: string[];
  note: string;
  onStart: () => void;
  art?: React.ReactNode;
}) {
  return (
    <div className="-mt-2 flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <CloseLink />
        {caption && <span className="text-[13px] font-medium text-t2">{caption}</span>}
      </div>
      <div className="relative h-[220px] overflow-hidden rounded-[28px] bg-ink text-white">
        {art ?? (
          <svg viewBox="0 0 361 220" width="100%" height="220" aria-hidden className="absolute inset-0">
            <polyline points="20,170 70,150 110,160 160,110 210,120 260,70 340,40" fill="none" stroke="#a58bc7" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="340" cy="40" r="6" fill="#a58bc7" />
            <path d="M30 30V80M30 32h34l-6 12 6 12H30" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="260" cy="70" r="4" fill="#e9110b" />
            <circle cx="110" cy="160" r="4" fill="#3b82f6" />
          </svg>
        )}
        <span className="absolute bottom-[18px] left-5 flex h-7 items-center rounded-[14px] bg-violet px-3 text-[13px] font-bold">{badge}</span>
      </div>
      <div className="flex flex-col gap-2.5">
        <h1 className="m-0 text-[34px] leading-[1.1] font-bold">{title}</h1>
        {paragraphs.map((p, k) => (
          <p key={k} className="m-0 text-[17px] leading-normal">
            {p}
          </p>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {chips.map((c) => (
          <XpChip key={c}>{c}</XpChip>
        ))}
      </div>
      <span className="-mt-2 text-[12px] leading-snug text-t2">{note}</span>
      <BottomBar>
        <button type="button" className={primaryBtn} onClick={onStart}>
          Начать
        </button>
      </BottomBar>
    </div>
  );
}

export function OptionButton({
  letter,
  text,
  picked,
  disabled,
  dim,
  tone,
  onClick,
}: {
  letter: string;
  text: string;
  picked: boolean;
  disabled?: boolean;
  dim?: boolean;
  /** Цвет после ответа (вердикт); без него — выбор красным. */
  tone?: { main: string; fg: string };
  onClick: () => void;
}) {
  const border = tone ? tone.main : picked ? "#e9110b" : "transparent";
  const lbg = tone ? tone.main : picked ? "#e9110b" : "#f7f7f5";
  const lfg = tone ? tone.fg : picked ? "#ffffff" : "#000000";
  return (
    <button
      type="button"
      role="radio"
      aria-checked={picked}
      disabled={disabled}
      onClick={onClick}
      className={cn("flex min-h-[60px] w-full items-center gap-3 rounded-[18px] border-2 bg-white px-3.5 py-2.5 text-left text-base leading-[1.3] font-medium", dim && "opacity-50")}
      style={{ borderColor: border }}
    >
      <span className="flex size-8 flex-none items-center justify-center rounded-full text-sm font-bold" style={{ background: lbg, color: lfg }} aria-hidden>
        {letter}
      </span>
      <span className="flex-1">{text}</span>
    </button>
  );
}

/** Карточка «Заработано» в итогах квеста. */
export function QuestReward({ finish, breakdown }: { finish: QuestFinish | null; breakdown: string }) {
  if (!finish) return <div className="h-24 animate-pulse rounded-3xl bg-white" />;
  return (
    <section className="flex items-center justify-between gap-3 rounded-3xl bg-white p-4" aria-label="Заработано">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[15px] font-semibold">Заработано</span>
        <span className="text-[13px] text-t2">{finish.alreadyRewarded ? "Повторное прохождение — без XP" : breakdown}</span>
      </div>
      <span className="text-[28px] font-bold whitespace-nowrap text-brand">+{finish.xp} XP</span>
    </section>
  );
}

export function QuestEnd({ next, onRestart }: { next: { href: string; title: string } | null; onRestart: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Link href={next?.href ?? "/learn"} className={primaryBtn}>
        {next ? `Дальше: ${next.title}` : "Продолжить"}
      </Link>
      <button type="button" onClick={onRestart} className="flex h-12 items-center justify-center text-[15px] font-semibold">
        Пройти ещё раз (XP не начисляются)
      </button>
    </div>
  );
}
