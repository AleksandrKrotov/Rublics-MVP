// Профиль — «Обучение» (макет «13.3»): текущий блок, карта пути, результаты тестов, темы для повторения.
import { Suspense } from "react";
import Link from "next/link";
import { IconCheck, IconChevronRight, IconLock, IconMedal } from "@/components/icons";
import { ProfileHeader, ProfileTabs } from "@/components/profile/profile-header";
import { formatDateMsk, plural } from "@/lib/format";
import { requireReadyPlayer } from "@/lib/player";
import { getProfileLearning } from "@/lib/profile/service";
import { cn } from "@/lib/utils";

const ICON_REPEAT = "M4 12a8 8 0 0114-5.3L20 9M20 4v5h-5M20 12a8 8 0 01-14 5.3L4 15M4 20v-5h5";

async function LearningTab() {
  const user = await requireReadyPlayer();
  const data = await getProfileLearning(user.id);
  const { active } = data;

  return (
    <>
      <ProfileHeader data={data.header} />
      <ProfileTabs active="learning" />
      <div className="mt-4 flex flex-col gap-4">
        {active && (
          <Link
            href={data.current?.href ?? "/learn"}
            className="flex items-center gap-4 rounded-3xl bg-violet py-[18px] pr-4 pl-5 text-white outline-none focus-visible:ring-2 focus-visible:ring-ring"
            data-testid="profile-learning-current"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-[13px] font-medium opacity-85">{data.current ? "Сейчас на пути" : "Пройдено всё, что открыто"}</span>
              <span className="text-[22px] leading-[1.2] font-bold">
                Блок {data.activeIndex + 1}: {active.title}
              </span>
              <div className="mt-2 h-1.5 overflow-hidden rounded-[3px] bg-white/25">
                <div className="h-full rounded-[3px] bg-white" style={{ width: `${active.stepsTotal ? (active.stepsDone / active.stepsTotal) * 100 : 0}%` }} />
              </div>
              <span className="text-[13px] opacity-90">
                Пройдено {active.stepsDone} из {active.stepsTotal} {plural(active.stepsTotal, ["шага", "шагов", "шагов"])}
              </span>
            </div>
            <span className="flex size-12 flex-none items-center justify-center rounded-full bg-white text-violet">
              <IconChevronRight />
            </span>
          </Link>
        )}

        <div className="flex flex-col gap-2">
          <h2 className="px-1 text-xl font-bold">Карта пути</h2>
          <div className="overflow-hidden rounded-[20px] bg-white" data-testid="profile-path">
            {data.blocks.map((b, i) => {
              const isActive = b.id === active?.id && !b.done;
              const best = b.examBest != null ? Math.round(b.examBest * 100) : null;
              const sub = b.done
                ? `${b.stepsTotal} ${plural(b.stepsTotal, ["шаг", "шага", "шагов"])}${best != null ? ` · тест сдан на ${best}%` : ""}`
                : !b.unlocked
                  ? `${b.stepsTotal} ${plural(b.stepsTotal, ["шаг", "шага", "шагов"])} · откроется после блока «${b.lockedBy}»`
                  : `${b.stepsDone} из ${b.stepsTotal} ${plural(b.stepsTotal, ["шага", "шагов", "шагов"])}`;
              return (
                <div key={b.id} className={cn("flex items-start gap-3 px-4 py-3.5", i > 0 && "border-t border-line")}>
                  <span
                    className={cn(
                      "flex size-9 flex-none items-center justify-center rounded-full",
                      b.done ? "bg-[#22c55e] text-ink" : isActive ? "bg-brand text-white" : "bg-hair text-t2",
                    )}
                  >
                    {b.done ? <IconCheck size={20} /> : isActive || b.unlocked ? <span className="text-[15px] font-bold">{i + 1}</span> : <IconLock size={18} />}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-xs font-medium text-t2">Блок {i + 1}</span>
                    <span className="text-base font-bold">{b.title}</span>
                    <span className="text-[13px] text-t2">{sub}</span>
                  </div>
                  {b.done && best != null && (
                    <span
                      className={cn(
                        "flex h-7 flex-none items-center gap-1 rounded-[14px] px-2.5 text-xs font-bold",
                        best === 100 ? "bg-[#fff1b8] text-[#7a5b00]" : "bg-hair text-[#3d3d3d]",
                      )}
                    >
                      <IconMedal size={14} />
                      {best}%
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <h2 className="px-1 text-xl font-bold">Результаты тестов</h2>
          <div className="overflow-hidden rounded-[20px] bg-white" data-testid="profile-tests">
            {data.tests.length === 0 ? (
              <Link href={data.current?.href ?? "/learn"} className="flex min-h-[60px] items-center gap-3 px-4 py-3 text-sm leading-snug text-t2">
                <span className="flex-1">Тестов пока не было. Первый тест — сразу после урока.</span>
                <IconChevronRight className="text-t2" />
              </Link>
            ) : (
              data.tests.map((t, i) => (
                <div key={t.key} className={cn("flex min-h-[60px] items-center gap-3 px-4 py-3", i > 0 && "border-t border-line")}>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[15px] font-semibold">{t.title}</span>
                    <span className="text-[13px] text-t2">{formatDateMsk(t.at)}</span>
                  </div>
                  <span
                    className={cn(
                      "flex h-7 flex-none items-center rounded-[14px] px-2.5 text-[13px] font-bold",
                      t.passed ? "bg-[#dcfce7] text-pos" : "bg-hair text-[#3d3d3d]",
                    )}
                  >
                    {t.score}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <h2 className="px-1 text-xl font-bold">Темы для повторения</h2>
          <div className="overflow-hidden rounded-[20px] bg-white" data-testid="profile-review">
            {data.review.length === 0 ? (
              <span className="flex min-h-16 items-center px-4 py-3 text-sm leading-snug text-t2">
                {data.tests.length === 0
                  ? "Здесь появятся темы, где в тестах были ошибки."
                  : "Ошибок в последних попытках нет — повторять пока нечего."}
              </span>
            ) : (
              data.review.map((r, i) => (
                <Link
                  key={r.key}
                  href={r.href}
                  className={cn("flex min-h-16 items-center gap-3 px-4 py-3 outline-none hover:bg-page/60 focus-visible:bg-page", i > 0 && "border-t border-line")}
                >
                  <span className="flex size-9 flex-none items-center justify-center rounded-full bg-[#fff1b8] text-[#7a5b00]">
                    <svg viewBox="0 0 24 24" className="ic size-5" aria-hidden>
                      <path d={ICON_REPEAT} />
                    </svg>
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[15px] font-semibold">{r.title}</span>
                    <span className="text-[13px] text-t2">
                      {r.mistakes} {plural(r.mistakes, ["ошибка", "ошибки", "ошибок"])} из {r.total}
                    </span>
                  </div>
                  <IconChevronRight className="text-t2" />
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export default function ProfileLearningPage() {
  return (
    <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-3xl bg-white" />}>
      <LearningTab />
    </Suspense>
  );
}
