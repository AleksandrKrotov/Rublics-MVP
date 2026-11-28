import { Suspense } from "react";
import Link from "next/link";
import { IconBolt, IconCheck, IconChevronDown, IconLock, IconTimer, IconTrophy } from "@/components/icons";
import { learning } from "@/config/economy";
import { formatInt, plural } from "@/lib/format";
import { activeBlock, examHref, practiceUnlocked, stepHref, type LearningPath, type PathBlock, type PathStep } from "@/lib/learning/path";
import { lessonTestMaxXp, questReward } from "@/lib/learning/scoring";
import { getLearningOverview } from "@/lib/learning/service";
import { requireReadyPlayer } from "@/lib/player";
import { cn } from "@/lib/utils";

// Экран «Обучение» — макет «8 · Обучение — дорожка «Тропа»»: уровень, дорожка текущего блока змейкой,
// пройденные блоки свёрнуты, следующие — пунктиром, «Практика» (пока «Скоро»). Тост «Новая ачивка» пока не показываем.

type Overview = Awaited<ReturnType<typeof getLearningOverview>>;

function LevelCard({ level }: { level: Overview["level"] }) {
  const pct = level.levelNeed ? Math.min(100, Math.round((level.levelXp / level.levelNeed) * 100)) : 100;
  return (
    <div className="flex flex-col gap-3.5 rounded-3xl bg-white p-4" data-testid="level-card">
      <div className="flex items-center gap-3.5">
        <span className="flex size-14 flex-none items-center justify-center rounded-full bg-brand text-2xl font-bold text-white" aria-hidden>
          {level.level}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[13px] font-medium text-t2">Уровень {level.level}</span>
          <span className="truncate text-xl font-bold">{level.title}</span>
        </div>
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
    </div>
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

// ── Змейка ──

const OFFSETS = [0, 59, 84, 59, 0, -59, -84, -59]; // смещения от центра в px макета (ширина 329)
const W = 329;
const STEP_Y = 96;
const CARD_H = 224; // место под карточку текущего шага

type Node = { key: string; x: number; y: number; size: number; current: boolean; href: string | null; label: string; sub: string; locked: boolean; render: React.ReactNode };

function nodeShape(kind: "LESSON" | "TEST" | "QUEST" | "EXAM", status: string, n: number, current: boolean) {
  const done = status === "passed";
  const locked = status === "locked" || status === "soon";
  if (kind === "QUEST") {
    return (
      <span className="relative flex size-[60px] items-center justify-center">
        <span className={cn("flex size-11 rotate-45 items-center justify-center rounded-[14px]", locked ? "bg-hair" : current ? "bg-brand" : "bg-ink")}>
          <span className={cn("flex -rotate-45", locked ? "text-t2" : "text-white")}>
            <svg className="ic" width={24} height={24} viewBox="0 0 24 24" aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M15.5 8.5l-2 5-5 2 2-5z" />
            </svg>
          </span>
        </span>
        {done && (
          <span className="absolute top-[-4px] left-10 flex size-[22px] items-center justify-center rounded-full border-2 border-white bg-buy text-ink">
            <IconCheck size={12} />
          </span>
        )}
      </span>
    );
  }
  const round = kind === "LESSON" ? "rounded-full" : "rounded-[20px]";
  if (current)
    return <span className={cn("flex size-[68px] items-center justify-center bg-brand text-[26px] font-bold text-white shadow-[0_0_0_6px_#fce2e1]", round)}>{kind === "LESSON" ? n : kind === "EXAM" ? <IconTrophy size={30} /> : <IconTimer size={28} />}</span>;
  if (done)
    return (
      <span className={cn("flex size-[60px] items-center justify-center bg-buy text-ink", round)}>
        <IconCheck size={28} />
      </span>
    );
  if (locked)
    return (
      <span className={cn("flex size-[60px] items-center justify-center bg-hair text-[22px] font-bold text-t2", round, status === "soon" && "border-2 border-dashed border-[#d4d4cf] bg-transparent")}>
        {kind === "LESSON" ? n : kind === "EXAM" ? <IconTrophy size={26} /> : <IconTimer size={26} />}
      </span>
    );
  // открыт, но не текущий (урок с несданным тестом)
  return <span className={cn("flex size-[60px] items-center justify-center border-2 border-hair bg-white text-[22px] font-bold", round)}>{kind === "LESSON" ? n : <IconTimer size={26} />}</span>;
}

function Trail({ block, currentHref }: { block: PathBlock; currentHref: string | null }) {
  const nodes: Node[] = [];
  let y = 36;
  let lessonN = 0;
  let curIndex = -1;
  const push = (n: Omit<Node, "x" | "y">) => {
    const i = nodes.length;
    nodes.push({ ...n, x: W / 2 + OFFSETS[i % OFFSETS.length], y });
    if (n.current) curIndex = i;
    y += n.current ? CARD_H : STEP_Y;
  };
  for (const s of block.steps) {
    if (s.kind === "LESSON") lessonN++;
    const href = stepHref(s);
    const current = currentHref === href;
    const locked = s.status === "locked" || s.status === "soon";
    push({ key: s.slug, size: current ? 68 : 60, current, href: locked ? null : href, label: s.title, sub: stepSub(s), locked, render: nodeShape(s.kind, s.status, lessonN, current) });
  }
  if (block.exam) {
    const href = examHref(block.slug);
    const current = currentHref === href;
    const st = block.exam.status;
    const sub =
      st === "passed"
        ? `Сдан на ${Math.round((block.exam.best ?? 1) * 100)}%`
        : st === "soon"
          ? "Скоро"
          : st === "open"
            ? `От ${Math.round(learning.passShare * 100)}% · можно пересдать`
            : "Откроется после всех шагов";
    push({
      key: "exam",
      size: current ? 68 : 60,
      current,
      href: st === "locked" || st === "soon" ? null : href,
      label: block.exam.title,
      sub: `${sub} · +${formatInt(learning.exam.rubliks)} рубликов · +${learning.exam.xp} XP`,
      locked: st === "locked" || st === "soon",
      render: nodeShape("EXAM", st, 0, current),
    });
  }
  const height = y - (nodes.at(-1)?.current ? CARD_H : STEP_Y) + 60;
  const seg = (a: Node, b: Node) => {
    const ya = a.y + (a.current ? 0 : 0);
    const mid = (ya + b.y) / 2;
    return `M${a.x} ${ya} C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y}`;
  };
  const doneUpTo = curIndex >= 0 ? curIndex : nodes.findIndex((n) => n.locked) - 1;
  const solid: string[] = [];
  const dashed: string[] = [];
  for (let i = 1; i < nodes.length; i++) (i <= doneUpTo ? solid : dashed).push(seg(nodes[i - 1], nodes[i]));
  const pct = (x: number) => `${(x / W) * 100}%`;

  return (
    <div className="relative mx-auto w-full max-w-[329px]" style={{ height }}>
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
        <path d={dashed.join(" ")} fill="none" stroke="#d4d4cf" strokeWidth={4} strokeDasharray="2 10" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <path d={solid.join(" ")} fill="none" stroke="#22c55e" strokeWidth={5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <ol className="m-0 list-none p-0">
        {nodes.map((n) => {
          const right = n.x <= W / 2; // подпись справа от узла, если он слева или в центре
          const shape = (
            <span className="flex items-center justify-center" style={{ width: n.size, height: n.size }}>
              {n.render}
            </span>
          );
          return (
            <li key={n.key} data-testid={`trail-${n.key}`} data-locked={n.locked ? "true" : "false"}>
              <div className="absolute z-[2]" style={{ left: `calc(${pct(n.x)} - ${n.size / 2}px)`, top: n.y - n.size / 2 }}>
                {n.href && !n.current ? (
                  <Link href={n.href} aria-label={`${n.label}: ${n.sub}`} className="flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {shape}
                  </Link>
                ) : (
                  <span aria-label={`${n.label}${n.locked ? " (закрыто)" : ""}`} role="img">
                    {shape}
                  </span>
                )}
              </div>
              {!n.current && (
                <div
                  className={cn("absolute flex w-[42%] flex-col gap-0.5", right ? "text-left" : "items-end text-right")}
                  style={right ? { left: `calc(${pct(n.x)} + ${n.size / 2 + 12}px)`, top: n.y - 24 } : { right: `calc(${pct(W - n.x)} + ${n.size / 2 + 12}px)`, top: n.y - 24 }}
                  aria-hidden
                >
                  <span className={cn("text-[14px] leading-tight font-semibold", n.locked && "text-t2")}>{n.label}</span>
                  <span className="text-[12px] leading-tight text-t2">{n.sub}</span>
                </div>
              )}
              {n.current && n.href && (
                <Link
                  href={n.href}
                  data-testid="current-step"
                  className="absolute inset-x-4 z-[3] flex h-[122px] flex-col justify-between rounded-[20px] bg-[#fce2e1] p-3.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  style={{ top: n.y + n.size / 2 + 12 }}
                >
                  <span aria-hidden className="absolute -top-[7px] size-3.5 rotate-45 rounded-[3px] bg-[#fce2e1]" style={{ left: `calc(${pct(n.x)} - 16px - 7px)` }} />
                  <span className="flex flex-col gap-0.5">
                    <span className="text-base font-bold">{n.label}</span>
                    <span className="text-[13px] text-[#3d3d3d]">{n.sub}</span>
                  </span>
                  <span className="flex h-11 items-center justify-center rounded-[22px] bg-brand text-[15px] font-semibold text-white">Продолжить</span>
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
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
              <Trail block={active} currentHref={currentHref} />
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
