"use client";

// Тост «Новая ачивка» (макет «8»): чёрная плашка сверху, нажатие — карточка достижения на «Прогрессе».
// Проверяет новые уведомления при смене экрана и по сигналу announceAchievements() (после урока, теста,
// квеста, сделки). Прочитанным отмечается, когда тост скрылся (время вышло, закрыли, нажали): если страницу
// перезагрузили посреди показа — тост покажется ещё раз, а не потеряется.
import { useCallback, useEffect, useRef, useState } from "react";
import { companionSay } from "@/lib/character/companion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CoinIcon } from "@/components/coin-badge";
import { ACHIEVEMENTS_EVENT } from "@/lib/achievement-events";

type Notice = { id: string; code: string; title: string; coins: number; xp?: number };

const SHOW_MS = 6000;
const TROPHY = "M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3";

export function AchievementToast() {
  const pathname = usePathname();
  const [queue, setQueue] = useState<Notice[]>([]);
  const seen = useRef(new Set<string>());

  const check = useCallback(async () => {
    try {
      const res = await fetch("/api/achievements/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const { items } = (await res.json()) as { items: Notice[] };
      const fresh = items.filter((n) => !seen.current.has(n.id));
      if (fresh.length === 0) return;
      fresh.forEach((n) => seen.current.add(n.id));
      setQueue((q) => [...q, ...fresh]);
    } catch {
      // Сеть недоступна — проверим на следующем экране
    }
  }, []);

  useEffect(() => {
    void check();
  }, [pathname, check]);

  useEffect(() => {
    const on = () => void check();
    window.addEventListener(ACHIEVEMENTS_EVENT, on);
    return () => window.removeEventListener(ACHIEVEMENTS_EVENT, on);
  }, [check]);

  const current = queue[0];
  const currentId = current?.id;
  const next = useCallback(() => {
    if (currentId) {
      void fetch("/api/achievements/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [currentId] }),
        keepalive: true,
      }).catch(() => {});
    }
    setQueue((q) => q.filter((n) => n.id !== currentId));
  }, [currentId]);

  // Помощник гордится вместе с игроком — один раз на пачку ачивок
  const hasNotice = Boolean(current);
  useEffect(() => {
    if (hasNotice) companionSay("achievement");
  }, [hasNotice]);

  useEffect(() => {
    if (!current) return;
    const t = setTimeout(next, SHOW_MS);
    return () => clearTimeout(t);
  }, [current, next]);

  if (!current) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+10px)] z-[60] flex justify-center px-3">
      <div
        role="status"
        className="toast-in pointer-events-auto flex w-full max-w-[440px] items-center gap-3 rounded-[20px] bg-ink py-2.5 pr-2 pl-3 text-white shadow-[0_8px_24px_rgba(0,0,0,.25)]"
        data-testid="achievement-toast"
      >
        <Link href={`/learn/achievements?a=${current.code}`} onClick={next} className="flex min-w-0 flex-1 items-center gap-3 outline-none">
          <span className="flex size-10 flex-none items-center justify-center rounded-full bg-violet" aria-hidden>
            <svg viewBox="0 0 24 24" className="ic size-[22px]">
              <path d={TROPHY} />
            </svg>
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-xs font-medium opacity-80">Новая ачивка</span>
            <span className="truncate text-[15px] font-semibold">{current.title}</span>
          </span>
          {(current.coins > 0 || (current.xp ?? 0) > 0) && (
            <span className="ml-auto flex flex-none flex-col items-end gap-0.5 text-sm font-semibold">
              {current.coins > 0 && (
                <span className="flex items-center gap-1">
                  <CoinIcon size={18} />+{current.coins}
                </span>
              )}
              {(current.xp ?? 0) > 0 && <span className="text-xs">+{current.xp} XP</span>}
            </span>
          )}
        </Link>
        <button type="button" onClick={next} aria-label="Закрыть уведомление" className="flex size-11 flex-none items-center justify-center">
          <svg viewBox="0 0 24 24" className="ic size-5" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </div>
  );
}
