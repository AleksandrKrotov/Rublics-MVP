import { Suspense } from "react";
import Link from "next/link";
import {
  IconBolt,
  IconCheck,
  IconFlame,
  IconLock,
  IconMedal,
  IconSnow,
  IconTimer,
  IconTrophy,
} from "@/components/icons";
import { learning, streak as streakCfg } from "@/config/economy";
import { formatInt, formatRub, plural } from "@/lib/format";
import { getLearningOverview } from "@/lib/learning/service";
import type { LearningPath, LessonStatus } from "@/lib/learning/path";
import { requireReadyPlayer } from "@/lib/player";
import { cn } from "@/lib/utils";

// Экран «Обучение» (макета пока нет — в стиле design/*: фон #f7f7f5, белые карточки r20–24, Inter).

function ProgressPanel({ level, streak }: Awaited<ReturnType<typeof getLearningOverview>>) {
  const pct = level.levelNeed ? Math.min(100, Math.round((level.levelXp / level.levelNeed) * 100)) : 100;
  return (
    <div className="flex flex-col gap-4 rounded-3xl bg-white px-4 pt-5 pb-4">
      <div className="flex items-center gap-3">
        <span
          className="flex size-12 flex-none items-center justify-center rounded-full bg-violet-soft text-xl font-bold text-violet"
          aria-hidden
        >
          {level.level}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[13px] font-medium text-t2">Уровень {level.level}</span>
          <span className="truncate text-[17px] font-bold">{level.title}</span>
        </div>
        <span className="text-[15px] font-semibold whitespace-nowrap">{formatInt(level.xp)} XP</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <div
          className="h-2 overflow-hidden rounded bg-page"
          role="progressbar"
          aria-label="Опыт до следующего уровня"
          aria-valuemin={0}
          aria-valuemax={level.levelNeed ?? 1}
          aria-valuenow={level.levelNeed ? level.levelXp : 1}
        >
          <div className="h-full rounded bg-violet" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-[13px] text-t2">
          {level.nextLevelXp != null
            ? `До ${level.level + 1}-го уровня — ${formatInt(level.nextLevelXp - level.xp)} XP`
            : "Максимальный уровень"}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1 rounded-2xl bg-page p-3">
          <span className={cn("flex items-center gap-1.5 text-[15px] font-bold", streak.current > 0 ? "text-brand" : "text-t2")}>
            <IconFlame size={20} />
            {streak.current} {plural(streak.current, ["день", "дня", "дней"])}
          </span>
          <span className="flex items-center gap-1 text-[13px] text-t2">
            <IconSnow size={14} />
            Заморозки: {streak.freezes} из {streakCfg.maxFreezes}
          </span>
        </div>
        {/* Ближайшая ачивка — заглушка до начисления достижений */}
        <div className="flex flex-col gap-1 rounded-2xl bg-page p-3" aria-label="Ближайшая ачивка (скоро)">
          <span className="flex items-center gap-1.5 text-[15px] font-bold">
            <IconMedal size={20} />
            <span className="truncate">Первый шаг</span>
          </span>
          <span className="text-[13px] text-t2">Ачивки — скоро</span>
        </div>
      </div>
    </div>
  );
}

const STATUS_TEXT: Record<LessonStatus, string> = {
  locked: "Откроется после теста прошлого урока",
  open: "Новый урок",
  read: "Прочитан · пройди тест",
  attempted: "Тест не сдан · можно ещё раз",
  passed: "Пройден",
};

function StepIcon({ status, n, current }: { status: LessonStatus | "exam-open" | "exam-locked" | "exam-passed"; n?: number; current: boolean }) {
  const base = "relative z-10 flex size-10 flex-none items-center justify-center rounded-full text-[15px] font-bold";
  if (status === "passed" || status === "exam-passed")
    return (
      <span className={cn(base, "bg-[#dcfce7] text-pos")}>
        <IconCheck size={20} />
      </span>
    );
  if (status === "locked" || status === "exam-locked")
    return (
      <span className={cn(base, "bg-hair text-t3")}>
        <IconLock size={18} />
      </span>
    );
  if (status === "exam-open")
    return (
      <span className={cn(base, current ? "bg-ink text-white" : "bg-violet-soft text-violet")}>
        <IconTrophy size={20} />
      </span>
    );
  return <span className={cn(base, current ? "bg-ink text-white" : "border-2 border-hair bg-white text-ink")}>{n}</span>;
}

function Path({ path, current }: { path: LearningPath; current: string | null }) {
  return (
    <>
      {path.map((b, bi) => (
        <section key={b.slug} className="flex flex-col gap-2" aria-label={b.title}>
          <div className="flex flex-col gap-0.5 px-1">
            <h2 className="m-0 text-xl font-bold">{b.exam ? `Блок ${bi + 1} · ${b.title}` : b.title}</h2>
            {b.subtitle && <span className="text-[13px] text-t2">{b.subtitle}</span>}
          </div>
          <ol className="m-0 list-none overflow-hidden rounded-[20px] bg-white p-0">
            {b.lessons.map((l, i) => {
              const isCurrent = current === `lesson:${l.slug}`;
              const content = (
                <>
                  <StepIcon status={l.status} n={i + 1} current={isCurrent} />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("text-[15px] font-semibold", l.status === "locked" && "text-t2")}>{l.title}</span>
                    <span className="text-[13px] text-t2">
                      {STATUS_TEXT[l.status]}
                      {l.minutes && l.status !== "locked" ? ` · ${l.minutes} мин` : ""}
                      {l.bestScore > 0 && l.status !== "locked" ? ` · лучший тест ${l.bestScore}/${learning.lessonTest.questions}` : ""}
                    </span>
                  </div>
                </>
              );
              const row = "relative flex min-h-[68px] items-center gap-3 px-4 py-3";
              return (
                <li key={l.slug} className={cn(i > 0 && "border-t border-line")}>
                  {l.status === "locked" ? (
                    <div className={row} aria-disabled="true">{content}</div>
                  ) : (
                    <Link href={`/learn/lesson/${l.slug}`} className={cn(row, "outline-none focus-visible:bg-page")}>
                      {content}
                    </Link>
                  )}
                </li>
              );
            })}
            {b.exam && (
              <li className="border-t border-line">
                {(() => {
                  const status = `exam-${b.exam.status}` as const;
                  const content = (
                    <>
                      <StepIcon status={status} current={current === `exam:${b.slug}`} />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className={cn("text-[15px] font-semibold", b.exam.status === "locked" && "text-t2")}>Экзамен блока</span>
                        <span className="text-[13px] text-t2">
                          {b.exam.status === "passed"
                            ? "Сдан"
                            : b.exam.status === "open"
                              ? `+${learning.exam.xp} XP и ${formatRub(learning.exam.rubliks, { decimals: 0 })} за первую сдачу`
                              : "Откроется, когда сдашь тесты всех уроков"}
                        </span>
                      </div>
                    </>
                  );
                  const row = "flex min-h-[68px] items-center gap-3 px-4 py-3";
                  return b.exam.status === "locked" ? (
                    <div className={row} aria-disabled="true">{content}</div>
                  ) : (
                    <Link href={`/learn/exam/${b.slug}`} className={cn(row, "outline-none focus-visible:bg-page")}>
                      {content}
                    </Link>
                  );
                })()}
              </li>
            )}
          </ol>
        </section>
      ))}
    </>
  );
}

function SoonTile({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div aria-disabled="true" className="flex flex-col gap-2 rounded-[20px] bg-white p-4">
      <div className="flex items-center justify-between">
        <i className="flex size-10 items-center justify-center rounded-2xl bg-page text-t2 not-italic">{icon}</i>
        <span className="rounded-[10px] bg-hair px-2 py-0.5 text-[11px] font-semibold text-t2">Скоро</span>
      </div>
      <span className="text-[15px] font-bold">{title}</span>
      <span className="text-[13px] leading-snug text-t2">{text}</span>
    </div>
  );
}

async function Learning() {
  const user = await requireReadyPlayer();
  const overview = await getLearningOverview(user.id);
  return (
    <>
      <ProgressPanel {...overview} />
      <div className="grid grid-cols-2 gap-2">
        <SoonTile icon={<IconBolt />} title="Челлендж" text="Ситуации на рынке: выбери, как поступить" />
        <SoonTile icon={<IconTimer />} title="Викторина" text="Как можно больше ответов за 2 минуты" />
      </div>
      {overview.path.length === 0 ? (
        <div className="rounded-[20px] bg-white px-4 py-8 text-center text-sm text-t2">Уроки скоро появятся</div>
      ) : (
        <Path path={overview.path} current={overview.current} />
      )}
    </>
  );
}

export default function LearnPage() {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="m-0 text-[28px] font-bold">Обучение</h1>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-3xl bg-white" />}>
        <Learning />
      </Suspense>
    </section>
  );
}
