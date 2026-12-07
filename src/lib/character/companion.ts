// Помощник: персонаж игрока реагирует на события жестом и короткой репликой (src/content/companion-lines.ts).
// Режим «Помощник: показывать / тише / скрыть» — cookie на устройстве. Событие из любого клиентского кода — companionSay().
import { companionLines, type CompanionEvent } from "@/content/companion-lines";
import type { Gesture } from "@/lib/character/motion";

export type CompanionMode = "full" | "quiet" | "off";
export const COMPANION_MODES: { id: CompanionMode; label: string; hint: string }[] = [
  { id: "full", label: "Показывать", hint: "Жест и реплика" },
  { id: "quiet", label: "Тише", hint: "Только жест, без реплик" },
  { id: "off", label: "Скрыть", hint: "Помощник не появляется" },
];

export const COMPANION_COOKIE = "rublics_companion";
export const COMPANION_EVENT = "rublics:companion";
export const COMPANION_MODE_EVENT = "rublics:companion-mode";

export function parseMode(value: string | null | undefined): CompanionMode {
  return value === "quiet" || value === "off" ? value : "full";
}

/** Жест на событие. */
export const COMPANION_GESTURE: Record<CompanionEvent, Gesture> = {
  buy: "buy",
  sell: "sell",
  correct: "correct",
  wrong: "think",
  noMoney: "careful",
  marketClosed: "careful",
  levelUp: "victory",
  move: "victory",
  achievement: "proud",
};

export const emotionFor = (gesture: Gesture) => (gesture === "think" || gesture === "careful" || gesture === "bump" ? "thinking" : "happy");

const turn = new Map<CompanionEvent, number>();

/** Реплика события: варианты по очереди (начало — случайное, чтобы не повторяться между визитами). */
export function lineFor(event: CompanionEvent, random = Math.random): string {
  const lines = companionLines[event];
  const i = turn.has(event) ? turn.get(event)! + 1 : Math.floor(random() * lines.length);
  turn.set(event, i);
  return lines[i % lines.length];
}

// ── браузер ──

export function readMode(): CompanionMode {
  if (typeof document === "undefined") return "full";
  const m = document.cookie.match(new RegExp(`(?:^|; )${COMPANION_COOKIE}=([^;]*)`));
  return parseMode(m?.[1]);
}

export function writeMode(mode: CompanionMode) {
  document.cookie = `${COMPANION_COOKIE}=${mode}; path=/; max-age=31536000; samesite=lax`;
  window.dispatchEvent(new CustomEvent(COMPANION_MODE_EVENT, { detail: mode }));
}

export type CompanionSay = { event: CompanionEvent; text?: string };

/** Попросить помощника отреагировать. Без подписчика (нет разделов с навигацией) — ничего не происходит. */
export function companionSay(event: CompanionEvent, text?: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<CompanionSay>(COMPANION_EVENT, { detail: { event, text } }));
}
