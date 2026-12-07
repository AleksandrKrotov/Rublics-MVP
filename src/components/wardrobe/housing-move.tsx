"use client";

// Окно «Новый уровень: новое жильё» (макет «15.4»): один раз после переезда. Проверяет GET /api/housing/move
// при смене экрана и по announceAchievements() (после урока, теста, квеста — там растёт уровень).
// Закрытие («Посмотреть дом» / «Позже») — POST: окно больше не покажется.
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { HousingScene } from "@/components/character/housing";
import { ACHIEVEMENTS_EVENT } from "@/lib/achievement-events";
import { companionSay } from "@/lib/character/companion";

type Move = { level: number; title: string; from: { stage: number; name: string }; to: { stage: number; name: string }; displaced: number };

const ICON_NEXT = "M9 6l6 6-6 6";

async function fetchMove(): Promise<Move | null> {
  try {
    const res = await fetch("/api/housing/move", { cache: "no-store" });
    if (!res.ok) return null;
    return ((await res.json()) as { move: Move | null }).move;
  } catch {
    return null; // Сеть недоступна — проверим на следующем экране
  }
}

export function HousingMoveDialog() {
  const pathname = usePathname();
  const router = useRouter();
  const [move, setMove] = useState<Move | null>(null);
  const primary = useRef<HTMLButtonElement>(null);
  // Закрытое окно не всплывает снова, пока POST в пути и экран уже сменился
  const closed = useRef<number | null>(null);

  // Сигнал «проверь ещё раз» (announceAchievements после урока, теста, квеста)
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void fetchMove().then((fresh) => {
      if (alive && fresh && fresh.to.stage !== closed.current) setMove(fresh);
    });
    return () => {
      alive = false;
    };
  }, [pathname, tick]);

  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    window.addEventListener(ACHIEVEMENTS_EVENT, on);
    return () => window.removeEventListener(ACHIEVEMENTS_EVENT, on);
  }, []);

  useEffect(() => {
    if (!move) return;
    primary.current?.focus();
    companionSay("move");
  }, [move]);

  const close = (goHome: boolean) => {
    closed.current = move?.to.stage ?? null;
    void fetch("/api/housing/move", { method: "POST", keepalive: true }).catch(() => {});
    setMove(null);
    if (goHome) router.push("/profile");
  };

  if (!move) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="move-title"
      data-testid="housing-move"
      className="fixed inset-0 z-[70] flex flex-col overflow-y-auto bg-violet text-white"
    >
      <svg viewBox="0 0 393 852" aria-hidden className="pointer-events-none absolute inset-x-0 top-0 mx-auto h-auto w-full max-w-[480px]">
        <circle cx="196" cy="260" r="170" fill="none" stroke="#fff" strokeOpacity=".08" strokeWidth="2" />
        <circle cx="196" cy="260" r="240" fill="none" stroke="#fff" strokeOpacity=".06" strokeWidth="2" />
        <rect x="46" y="120" width="10" height="10" rx="3" fill="#ffca04" transform="rotate(20 51 125)" />
        <rect x="330" y="150" width="12" height="12" rx="3" fill="#fff" transform="rotate(-15 336 156)" />
        <rect x="80" y="260" width="8" height="8" rx="2" fill="#e9110b" transform="rotate(35 84 264)" />
        <rect x="320" y="330" width="10" height="10" rx="3" fill="#ffca04" transform="rotate(10 325 335)" />
      </svg>
      <div className="relative mx-auto flex w-full max-w-[480px] flex-1 flex-col items-center justify-center gap-3.5 px-6 pt-[calc(env(safe-area-inset-top)+24px)] text-center">
        <span className="text-[15px] font-semibold opacity-85">Новый уровень</span>
        <div className="flex size-[132px] items-center justify-center rounded-full bg-[conic-gradient(#ffca04,#fff1b8,#ffca04,#e6a800,#ffca04)]">
          <div className="flex size-[116px] items-center justify-center rounded-full bg-violet-soft text-[56px] font-bold text-violet">{move.level}</div>
        </div>
        <h1 id="move-title" className="mt-2 text-[30px] leading-[1.1] font-bold">
          {move.title}
        </h1>
        <span className="text-base leading-[1.4] opacity-90">Ты достиг {move.level} уровня, а ещё ты переезжаешь.</span>
        <div className="mt-2 flex w-full flex-col gap-3 rounded-[20px] bg-white/15 px-3.5 pt-3.5 pb-3 text-left">
          <span className="text-[13px] font-medium opacity-85">Новое жильё</span>
          <div className="flex items-center gap-2">
            {[move.from, move.to].map((h, i) => (
              <div key={h.stage} className="contents">
                {i === 1 && (
                  <svg viewBox="0 0 24 24" aria-hidden className="ic size-[22px] flex-none opacity-90">
                    <path d={ICON_NEXT} />
                  </svg>
                )}
                <div className="flex flex-1 flex-col gap-2">
                  <div className="relative h-[104px] overflow-hidden rounded-2xl">
                    <HousingScene stage={h.stage} />
                  </div>
                  <span className="text-center text-[13px] font-semibold" data-testid={i ? "move-to" : "move-from"}>
                    {h.name}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <span className="text-[13px] leading-[1.4] opacity-90">
            Вещи из гардероба переедут вместе с тобой.{" "}
            {move.displaced > 0
              ? "Кое-что не поместилось — оно осталось в инвентаре, ничего не потеряно."
              : "Если что-то не поместится, оно останется в инвентаре."}
          </span>
        </div>
      </div>
      <div className="relative mx-auto flex w-full max-w-[480px] flex-col gap-2 px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+32px)]">
        <button
          ref={primary}
          type="button"
          onClick={() => close(true)}
          className="flex h-14 items-center justify-center rounded-[18px] bg-white text-base font-bold text-violet outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          Посмотреть дом
        </button>
        <button type="button" onClick={() => close(false)} className="flex h-12 items-center justify-center rounded-[18px] text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-white/60">
          Позже
        </button>
      </div>
    </div>
  );
}
