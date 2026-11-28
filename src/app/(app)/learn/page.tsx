import { Suspense } from "react";
import Link from "next/link";
import { IconBolt, IconCheck, IconChevronDown, IconChevronRight, IconLock, IconTimer } from "@/components/icons";
import { Trail, type TrailNode } from "@/components/learning/trail";
import { learning } from "@/config/economy";
import { formatInt, plural } from "@/lib/format";
import { activeBlock, examHref, practiceUnlocked, stepHref, type LearningPath, type PathBlock, type PathStep } from "@/lib/learning/path";
import { lessonTestMaxXp, questReward } from "@/lib/learning/scoring";
import { getLearningOverview } from "@/lib/learning/service";
import { requireReadyPlayer } from "@/lib/player";
import { cn } from "@/lib/utils";

// Экран «Обучение» — макет «8 · Обучение — дорожка «Тропа»»: уровень, дорожка текущего блока змейкой,
// пройденные блоки свёрнуты, следующие — пунктиром, «Практика» (пока «Скоро»). Карточка уровня ведёт на «Прогресс» (макет «8.1»).

type Overview = Awaited<ReturnType<typeof getLearningOverview>>;

function LevelCard({ level }: { level: Overview["level"] }) {
  const pct = level.levelNeed ? Math.min(100, Math.round((level.levelXp / level.levelNeed) * 100)) : 100;
  return (
    <Link
      href="/learn/achievements"
      className="flex flex-col gap-3.5 rounded-3xl bg-white p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="level-card"
    >
      <div className="flex items-center gap-3.5">
        <span className="flex size-14 flex-none items-center justify-center rounded-full bg-brand text-2xl font-bold text-white" aria-hidden>
          {level.level}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[13px] font-medium text-t2">Уровень {level.level}</span>
          <span className="truncate text-xl font-bold">{level.title}</span>
        </div>
        <IconChevronRight size={20} className="text-t2" />
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="h-2 overflow-hidden rounded bg-hair" role="progressbar" aria-label="Опыт до следующего уровня" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <i className="block h-full rounded bg-brand" style={{ width: `${pct}%` }} />
        </div>
        {level.levelNeed != null ? (
          <div className="flex justify-between text-[13px]">
            <span className="font-semibold">
              {formatInt(level.levelXp)} / {formatInt(level.levelNeed)} XP
            </span>
            <span className="text-t2">до уровня {level.level + 1}</span>
          </div>
        ) : (
          <span className="text-[13px] text-t2">{formatInt(level.xp)} XP · максимальный уровень</span>
        )}
      </div>
    </Link>
  );
}

const KIND_LABEL = { LESSON: "Урок", TEST: "Тест", QUEST: "Квест" } as const;

/** Что даёт шаг (подпись под названием). */
function reward(s: PathStep) {
  if (s.kind === "LESSON") return `+${learning.lessonRead.xp + lessonTestMaxXp(s.questions || undefined)} XP`;
  if (s.kind === "TEST") return `+${learning.blockTest.xp} XP`;
  return `от +${questReward(s.slug).completeXp} XP`;
}

function stepSub(s: PathStep) {
  if (s.status === "soon") return "Скоро";
  if (s.status === "passed") {
    if (s.kind === "LESSON") return `Пройден · тест ${s.bestScore}/${s.questions}`;
    if (s.kind === "TEST") return `Сдан · ${s.bestScore}/${s.questions}`;
    return "Пройден";
  }
  if (s.status === "attempted") return s.kind === "TEST" ? `Не сдан · лучший ${s.bestScore}/${s.questions}` : `Тест ${s.bestScore}/${s.questions} · можно пересдать`;
  return s.kind === "LESSON" ? reward(s) : `${KIND_LABEL[s.kind]} · ${reward(s)}`;
}

// ── Змейка: данные узлов, отрисовка и плашки — клиентский компонент Trail ──

function trailNodes(block: PathBlock, currentHref: string | null): TrailNode[] {
  const nodes: TrailNode[] = [];
  let lessonN = 0;
  for (const s of block.steps) {
    if (s.kind === "LESSON") lessonN++;
    const href = stepHref(s);
    const state = s.status === "passed" || s.status === "locked" || s.status === "soon" ? s.status : "open";
    nodes.push({
      key: s.slug,
      kind: s.kind,
      state,
      n: lessonN,
      current: currentHref === href,
      started: s.status === "attempted" || s.status === "read",
      label: s.title,
      sub: stepSub(s),
      reward: s.kind === "LESSON" ? `Урок · ${reward(s)}` : `${KIND_LABEL[s.kind]} · ${reward(s)}`,
      lockedText: "Откроется после предыдущего шага",
      href: state === "locked" || state === "soon" ? null : href,
    });
  }
  if (block.exam) {
    const href = examHref(block.slug);
    const st = block.exam.status;
    const prize = `+${formatInt(learning.exam.rubliks)} рубликов · +${learning.exam.xp} XP`;
    const sub =
      st === "passed"
        ? `Сдан на ${Math.round((block.exam.best ?? 1) * 100)}%`
        : st === "soon"
          ? "Скоро"
          : st === "open"
            ? `От ${Math.round(learning.passShare * 100)}% · можно пересдать`
            : "Откроется после всех шагов";
    nodes.push({
      key: "exam",
      kind: "EXAM",
      state: st,
      n: 0,
      current: currentHref === href,
      started: block.exam.best != null,
      label: block.exam.title,
      sub: `${sub} · ${prize}`,
      reward: `Финальный тест · ${prize}`,
      lockedText: "Откроется после всех шагов",
      href: st === "locked" || st === "soon" ? null : href,
    });
  }
  return nodes;
}

function stepsDone(b: PathBlock) {
  return b.steps.filter((s) => s.status === "passed").length + (b.exam?.status === "passed" ? 1 : 0);
}
const stepsTotal = (b: PathBlock) => b.steps.length + (b.exam ? 1 : 0);

function DoneBlock({ b, n }: { b: PathBlock; n: number }) {
  return (
    <details className="group overflow-hidden rounded-3xl bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <span className="flex size-8 flex-none items-center justify-center rounded-full bg-buy text-ink">
          <IconCheck size={18} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[12px] font-medium text-t2">Блок {n}</span>
          <span className="text-base font-bold">{b.title}</span>
          <span className="text-[13px] text-t2">
            {stepsTotal(b)} {plural(stepsTotal(b), ["шаг", "шага", "шагов"])}
            {b.exam?.best != null ? ` · финальный тест сдан на ${Math.round(b.exam.best * 100)}%` : ""}
          </span>
        </span>
        <IconChevronDown className="text-t2 transition-transform group-open:rotate-180" />
      </summary>
      <ul className="m-0 flex list-none flex-col border-t border-line px-4 pt-1.5 pb-2.5">
        {b.steps.map((s) => (
          <li key={s.slug}>
            <Link href={stepHref(s)} className="flex min-h-10 items-center gap-2.5">
              <span className="flex size-[22px] flex-none items-center justify-center rounded-full bg-buy text-ink">
                <IconCheck size={12} />
              </span>
              <span className="flex-1 text-[14px] font-semibold">{s.title}</span>
              <span className="text-[12px] text-t2">{KIND_LABEL[s.kind]}</span>
            </Link>
          </li>
        ))}
        {b.exam && (
          <li>
            <Link href={examHref(b.slug)} className="flex min-h-10 items-center gap-2.5">
              <span className="flex size-[22px] flex-none items-center justify-center rounded-full bg-buy text-ink">
                <IconCheck size={12} />
              </span>
              <span className="flex-1 text-[14px] font-semibold">{b.exam.title}</span>
              <span className="text-[13px] font-semibold text-pos">сдан на {Math.round((b.exam.best ?? 1) * 100)}%</span>
            </Link>
          </li>
        )}
      </ul>
    </details>
  );
}

function LaterBlock({ b, n, path }: { b: PathBlock; n: number; path: LearningPath }) {
  const openerIndex = b.lockedBy ? path.findIndex((x) => x.title === b.lockedBy) + 1 : 0;
  const allSoon = b.steps.every((s) => s.comingSoon);
  return (
    <div className="flex items-center gap-3 rounded-3xl border-[1.5px] border-dashed border-[#d4d4cf] p-[14.5px]" data-testid={`block-${b.slug}`}>
      <span className="flex size-8 flex-none items-center justify-center rounded-full bg-hair text-t2">
        <IconLock size={16} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[12px] font-medium text-t2">Блок {n}</span>
        <span className="text-base font-bold text-[#3d3d3d]">{b.title}</span>
        <span className="text-[13px] text-t2">
          {stepsTotal(b)} {plural(stepsTotal(b), ["шаг", "шага", "шагов"])}
          {b.lockedBy ? ` · откроется после финального теста блока ${openerIndex}` : allSoon ? " · скоро" : ""}
        </span>
      </span>
      {allSoon && <span className="rounded-[10px] bg-hair px-2 py-0.5 text-[11px] font-semibold text-t2">Скоро</span>}
    </div>
  );
}

function Practice({ open }: { open: boolean }) {
  const cards = [
    { title: "Челлендж", text: "Истории на выдуманной бирже", icon: <IconBolt />, cls: "bg-ink text-white" },
    { title: "Викторина", text: `Вопросы на время, ${learning.quiz.durationSeconds / 60} минуты`, icon: <IconTimer />, cls: "bg-violet text-white" },
  ];
  return (
    <section className="flex flex-col gap-2.5" aria-label="Практика">
      <h2 className="m-0 px-1 text-xl font-bold">Практика</h2>
      <div className="flex gap-3">
        {cards.map((c) => (
          <div key={c.title} aria-disabled="true" className={cn("relative flex min-h-[150px] flex-1 flex-col justify-between gap-3 rounded-3xl p-4", c.cls)}>
            <div className="flex items-start justify-between">
              <span className="flex size-11 items-center justify-center rounded-[14px] bg-white/16">{c.icon}</span>
              <span className="rounded-[10px] bg-white/20 px-2 py-0.5 text-[11px] font-semibold">Скоро</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-lg font-bold">{c.title}</span>
              <span className="text-[13px] leading-[1.3] opacity-85">{c.text}</span>
            </div>
          </div>
        ))}
      </div>
      {!open && <span className="px-1 text-[13px] text-t2">Откроется после финального теста блока 1</span>}
    </section>
  );
}

async function Learning() {
  const user = await requireReadyPlayer();
  const overview = await getLearningOverview(user.id);
  const { path } = overview;
  if (path.length === 0) return <div className="rounded-3xl bg-white px-4 py-8 text-center text-sm text-t2">Уроки скоро появятся</div>;
  const active = activeBlock(path);
  const ai = active ? path.indexOf(active) : -1;
  const early = path.slice(0, Math.max(0, ai));
  const later = path.slice(ai + 1);
  const currentHref = overview.current?.href ?? null;
  return (
    <>
      <LevelCard level={overview.level} />
      <section className="flex flex-col gap-2.5" aria-label="Дорожка уроков">
        <h2 className="m-0 px-1 text-xl font-bold">Дорожка уроков</h2>
        {early.map((b, i) => (
          <DoneBlock key={b.slug} b={b} n={i + 1} />
        ))}
        {active && (
          <div className="flex flex-col gap-1.5 rounded-3xl bg-white px-4 pt-4 pb-2" data-testid={`block-${active.slug}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-[12px] font-medium text-t2">Блок {ai + 1}</span>
                <span className="text-xl font-bold">{active.title}</span>
              </div>
              <span className="flex h-7 flex-none items-center rounded-[14px] bg-[#fce2e1] px-2.5 text-[13px] font-bold text-brand">
                {stepsDone(active)} из {stepsTotal(active)} шагов
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded bg-hair">
              <i className="block h-full rounded bg-brand" style={{ width: `${(stepsDone(active) / stepsTotal(active)) * 100}%` }} />
            </div>
            <div className="mt-2">
              <Trail nodes={trailNodes(active, currentHref)} />
            </div>
          </div>
        )}
        {later.map((b, i) => (
          <LaterBlock key={b.slug} b={b} n={ai + 2 + i} path={path} />
        ))}
      </section>
      <Practice open={practiceUnlocked(path)} />
    </>
  );
}

export default function LearnPage() {
  return (
    <section className="flex flex-col gap-5">
      <h1 className="m-0 text-[28px] font-bold">Обучение</h1>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-3xl bg-white" />}>
        <Learning />
      </Suspense>
    </section>
  );
}
