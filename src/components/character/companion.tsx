"use client";

// Помощник: персонаж игрока с облачком-репликой (облачко и жесты основаны на работе moti4k,
// github.com/moti4k/Rublics, web/js/companion.js и character-motion.js).
// CompanionHost (layout разделов) слушает companionSay() и показывает персонажа с облачком у нижнего меню.
// Анимация только по событию; при «уменьшить движение» жестов нет, реплика остаётся.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CharacterAvatar } from "@/components/character/avatar";
import type { Look } from "@/content/character";
import type { CompanionEvent } from "@/content/companion-lines";
import {
  COMPANION_EVENT,
  COMPANION_GESTURE,
  COMPANION_MODE_EVENT,
  emotionFor,
  lineFor,
  readMode,
  type CompanionMode,
  type CompanionSay,
} from "@/lib/character/companion";
import type { WornCodes } from "@/lib/character/appearance";
import { playGesture, reducedMotion, speak, speechDuration, stopGesture, stopSpeech, type Gesture } from "@/lib/character/motion";

type Appearance = { look: Look; worn: WornCodes };
const MIN_SHOW_MS = 1600;
type Reaction = { id: number; text: string; gesture: Gesture };

const subscribeMode = (cb: () => void) => {
  window.addEventListener(COMPANION_MODE_EVENT, cb);
  return () => window.removeEventListener(COMPANION_MODE_EVENT, cb);
};

/** Режим помощника (cookie на устройстве); на сервере — «показывать». */
export function useCompanionMode(): CompanionMode {
  return useSyncExternalStore(subscribeMode, readMode, () => "full");
}

/** Жест + рот «говорит», пока видна реплика; потом облачко само прячется. */
function useReaction(artRef: React.RefObject<HTMLElement | null>, mode: CompanionMode) {
  const [reaction, setNow] = useState<Reaction | null>(null);
  // Две реакции подряд (покупка и сразу ачивка): вторая ждёт, пока первая доиграет хотя бы MIN_SHOW_MS
  const shownAt = useRef(0);
  const later = useRef<number | undefined>(undefined);
  const setReaction = useCallback((r: Reaction | null) => {
    window.clearTimeout(later.current);
    const wait = r ? shownAt.current + MIN_SHOW_MS - performance.now() : 0;
    const show = () => {
      if (r) shownAt.current = performance.now();
      setNow(r);
    };
    if (wait > 0) later.current = window.setTimeout(show, wait);
    else show();
  }, []);
  useEffect(() => () => window.clearTimeout(later.current), []);
  useEffect(() => {
    if (!reaction) return;
    const el = artRef.current;
    playGesture(el, reaction.gesture);
    if (mode === "full") speak(el, reaction.text);
    const hide = window.setTimeout(() => setReaction(null), Math.max(3100, speechDuration(reaction.text) + 1500));
    return () => {
      window.clearTimeout(hide);
      if (el) {
        stopGesture(el);
        stopSpeech(el);
      }
    };
  }, [reaction, mode, artRef, setReaction]);
  return [reaction, setReaction] as const;
}

const idRef = { n: 0 };
const make = (event: CompanionEvent, text?: string): Reaction => ({ id: ++idRef.n, text: text ?? lineFor(event), gesture: COMPANION_GESTURE[event] });

function Bubble({ text, onClose, tail }: { text: string; onClose: () => void; tail: "left" | "bottom" }) {
  return (
    <div className="relative min-w-0 flex-1 rounded-2xl bg-white py-2.5 pr-9 pl-3 shadow-[0_4px_16px_rgba(82,44,128,.12)]" data-testid="companion-bubble">
      <span
        aria-hidden
        className={
          tail === "left"
            ? "absolute top-1/2 -left-1.5 size-3 -translate-y-1/2 rotate-45 bg-white"
            : "absolute -bottom-1.5 left-8 size-3 rotate-45 bg-white"
        }
      />
      <p className="relative text-[14px] leading-[1.4] font-semibold" aria-hidden>
        {text}
      </p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Скрыть реплику"
        className="absolute top-0 right-0 flex size-9 items-center justify-center rounded-tr-2xl text-lg text-t2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        ×
      </button>
    </div>
  );
}

/** Облачко помощника у нижнего меню — появляется только на событиях. */
export function CompanionHost() {
  const mode = useCompanionMode();
  const art = useRef<HTMLDivElement>(null);
  const [reaction, setReaction] = useReaction(art, mode);
  const [appearance, setAppearance] = useState<Appearance | null>(null);
  const loading = useRef<Promise<Appearance | null> | null>(null);

  const load = useCallback(() => {
    loading.current ??= fetch("/api/character", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Appearance>) : null))
      .catch(() => null)
      .finally(() => window.setTimeout(() => (loading.current = null), 60_000));
    return loading.current;
  }, []);

  useEffect(() => {
    const on = (e: Event) => {
      const { event, text } = (e as CustomEvent<CompanionSay>).detail;
      if (mode === "off" || document.hidden) return;
      const r = make(event, text);
      if (mode === "quiet" && reducedMotion()) return;
      void load().then((a) => {
        if (!a) return;
        setAppearance(a);
        setReaction(r);
      });
    };
    window.addEventListener(COMPANION_EVENT, on);
    return () => window.removeEventListener(COMPANION_EVENT, on);
  }, [mode, load, setReaction]);

  useEffect(() => {
    if (!reaction) return;
    const close = () => setReaction(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    const vis = () => document.hidden && close();
    window.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [reaction, setReaction]);

  const text = mode === "full" ? reaction?.text : undefined;
  return (
    <>
      <p role="status" className="sr-only">
        {text ?? ""}
      </p>
      {reaction && appearance && (
        <aside
          aria-label="Реакция персонажа"
          data-testid="companion"
          data-gesture={reaction.gesture}
          className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom)+12px)] z-[80] mx-auto flex max-w-md items-end gap-2 px-3"
        >
          <div ref={art} className="w-[64px] flex-none">
            <CharacterAvatar look={appearance.look} worn={appearance.worn} width={64} emotion={emotionFor(reaction.gesture)} label="Твой персонаж" />
          </div>
          {text && (
            <div className="pointer-events-auto mb-10 flex min-w-0 flex-1">
              <Bubble text={text} tail="left" onClose={() => setReaction(null)} />
            </div>
          )}
        </aside>
      )}
    </>
  );
}
