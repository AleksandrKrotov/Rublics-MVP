"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { IconCheck, IconClose } from "@/components/icons";
import { BottomBar, CloseLink, Disclaimer, Segments, primaryBtn, whiteBtn } from "@/components/learning/ui";
import { learning } from "@/config/economy";
import { formatInt, formatRub } from "@/lib/format";
import { cn } from "@/lib/utils";
import { scrollAppToTop } from "@/lib/scroll-top";
import { announceAchievements } from "@/lib/achievement-events";
import { companionSay } from "@/lib/character/companion";
import { CoinIcon } from "@/components/coin-badge";

// Тест шага (урока или блока) и финальный тест блока (макеты «9 · Экзамен блока», «9.1 · Итоги экзамена»).
// Тест шага: вопрос → «Ответить» → верный ответ и разбор → … → итоги. Финальный: ответы без подсказок, разбор — после.
// Верные ответы клиент не знает: каждый ответ проверяет сервер, итог и награды считает тоже он.
// Варианты перемешаны сервером при каждой попытке; буквы А–Г — по порядку на экране.

type Question = { id: string; text: string; image: string | null; options: { id: string; text: string }[] };
type Checked = { optionId: string; correct?: boolean; correctOptionId?: string; explanation?: string | null };
type LevelUp = { level: number; title: string; frame: string | null; rubliks: number };
type Unlock = { type: string; title: string; text: string; assetClass?: string; block?: string };
type ReviewItem = { questionId: string; text: string; options: { id: string; text: string }[]; picked: string | null; correctOptionId: string; correct: boolean; explanation: string | null };
type LevelView = { level: number; levelXp: number; levelNeed: number | null };
type Result = {
  kind: "TEST" | "EXAM";
  stepKind: "LESSON" | "TEST" | "QUEST" | null;
  firstAttempt: boolean;
  level: LevelView;
  correct: number;
  total: number;
  need: number;
  passed: boolean;
  title: string;
  text: string;
  xp: number;
  rubliks: number;
  /** Монеты за первую сдачу экзамена (в старых итогах поля нет). */
  coins?: number;
  alreadyRewarded: boolean;
  unlocked: { assetClass: string; message: string } | null;
  opened: Unlock[];
  hints: { text: string; steps: { title: string; href: string }[] }[];
  review: ReviewItem[];
  levelUps: LevelUp[];
};

type Props = {
  kind: "TEST" | "EXAM";
  slug: string;
  /** Подпись над полоской: «Тест · Деньги и инфляция», «Финальный тест · Деньги и инвестиции». */
  caption: string;
  /** Куда «Перечитать урок» (для теста урока). */
  lessonHref?: string;
  next?: { href: string; title: string } | null;
  /** Мостик к следующему шагу (из урока). */
  bridge?: string | null;
  /** Демо-стенд: рейтинга там нет — не упоминаем его в итогах. */
  hideRating?: boolean;
};

const LETTERS = ["А", "Б", "В", "Г"];
const FRAME: Record<string, string> = { bronze: "бронзовая", silver: "серебряная", gold: "золотая" };

async function post<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message ?? "Не получилось. Попробуй ещё раз.");
  if (url.endsWith("/finish")) announceAchievements();
  return data as T;
}

function Letter({ k, tone }: { k: number; tone: "idle" | "picked" | "right" | "wrong" }) {
  return (
    <span
      className={cn(
        "flex size-8 flex-none items-center justify-center rounded-full text-sm font-bold",
        tone === "idle" && "bg-page text-ink",
        tone === "picked" && "bg-brand text-white",
        tone === "right" && "bg-buy text-ink",
        tone === "wrong" && "bg-[#b91c1c] text-white",
      )}
      aria-hidden
    >
      {LETTERS[k]}
    </span>
  );
}

/** Новый уровень — отдельный экран после итогов. */
function LevelUpScreen({ ups, onDone }: { ups: LevelUp[]; onDone: () => void }) {
  const top = ups.at(-1)!;
  useEffect(() => companionSay("levelUp"), []);
  const frames = ups.filter((u) => u.frame);
  const rub = ups.reduce((s, u) => s + u.rubliks, 0);
  return (
    <div className="flex flex-col items-center gap-5 rounded-[28px] bg-white px-4 py-8 text-center" role="dialog" aria-label="Новый уровень">
      <span className="text-[13px] font-semibold tracking-wide text-brand uppercase">Новый уровень!</span>
      <span className="flex size-28 items-center justify-center rounded-full bg-brand text-[48px] font-bold text-white">{top.level}</span>
      <div className="flex flex-col gap-1">
        <span className="text-[24px] font-bold">{top.title}</span>
        <span className="text-sm text-t2">Уровень {top.level}</span>
      </div>
      {(frames.length > 0 || rub > 0) && (
        <div className="flex w-full flex-col gap-2 rounded-2xl bg-page p-4 text-left text-[15px]">
          <span className="text-[13px] font-semibold text-t2">Награда</span>
          {frames.map((u) => (
            <span key={u.level} className="font-semibold">
              Рамка аватара: {FRAME[u.frame!] ?? u.frame}
            </span>
          ))}
          {rub > 0 && <span className="font-semibold text-pos">+{formatRub(rub, { decimals: 0 })} на счёт</span>}
        </div>
      )}
      <button type="button" className={primaryBtn} onClick={onDone}>
        Продолжить
      </button>
    </div>
  );
}

/** «Разобрать ошибки» / «Разобрать ответы»: вопросы с выбранным и верным вариантом и разбором. */
function Review({ items, onBack, title }: { items: ReviewItem[]; onBack: () => void; title: string }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Закрыть разбор" className="flex size-11 items-center justify-center rounded-full bg-white">
          <IconClose />
        </button>
        <h1 className="m-0 text-[22px] font-bold">{title}</h1>
      </div>
      {items.length === 0 && <p className="m-0 rounded-3xl bg-white p-4 text-[15px]">Ошибок нет — разбирать нечего.</p>}
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {items.map((q, n) => (
          <li key={q.questionId} className="flex flex-col gap-3 rounded-3xl bg-white p-4" data-testid="review-item">
            <span className={cn("text-[13px] font-bold", q.correct ? "text-pos" : "text-brand")}>{q.correct ? "Верно" : q.picked ? "Ошибка" : "Без ответа"}</span>
            <span className="text-[17px] leading-snug font-bold">
              {n + 1}. {q.text}
            </span>
            <div className="flex flex-col gap-1.5">
              {q.options.map((o) => {
                const right = o.id === q.correctOptionId;
                const wrong = o.id === q.picked && !right;
                return (
                  <span
                    key={o.id}
                    className={cn(
                      "flex items-center gap-2 rounded-2xl px-3 py-2 text-[14px]",
                      right ? "bg-[#dcfce7] font-semibold" : wrong ? "bg-[#fce2e1]" : "bg-page text-t2",
                    )}
                  >
                    <span className="flex-1">{o.text}</span>
                    {right && <IconCheck size={18} className="text-pos" />}
                    {wrong && <IconClose size={18} className="text-brand" />}
                    <span className="sr-only">{right ? "верный ответ" : wrong ? "твой ответ" : ""}</span>
                  </span>
                );
              })}
            </div>
            {q.explanation && <p className="m-0 text-[14px] leading-snug">{q.explanation}</p>}
          </li>
        ))}
      </ol>
      <button type="button" className={primaryBtn} onClick={onBack}>
        К итогам
      </button>
    </div>
  );
}

function StepResult({
  result,
  next,
  bridge,
  lessonHref,
  onRestart,
  onReview,
  onLevel,
}: {
  result: Result;
  next?: { href: string; title: string } | null;
  bridge?: string | null;
  lessonHref?: string;
  onRestart: () => void;
  onReview: () => void;
  onLevel: (() => void) | null;
}) {
  const wrong = result.total - result.correct;
  const lv = result.level;
  const pct = lv.levelNeed ? Math.min(100, (lv.levelXp / lv.levelNeed) * 100) : 100;
  const levelPending = result.levelUps.length > 0 && onLevel;
  return (
    <div className="flex flex-col gap-4 pt-4" data-testid="quiz-result">
      <div className="flex flex-col items-center gap-2.5 pt-2 text-center">
        {result.passed ? (
          <span className="flex size-[88px] items-center justify-center rounded-full bg-buy text-ink" aria-hidden>
            <IconCheck size={44} />
          </span>
        ) : (
          <span className="flex size-[88px] items-center justify-center rounded-full bg-violet text-[34px] font-bold text-white" aria-hidden>
            {result.correct}/{result.total}
          </span>
        )}
        <h1 className="m-0 mt-2 text-[30px] leading-tight font-bold">{result.title}</h1>
        <span className="text-[16px] leading-[1.4] text-t2">
          {result.passed ? `${result.correct} из ${result.total} верных ответов. ${result.text}` : result.text}
        </span>
      </div>

      <section className="rounded-3xl bg-white px-4 pt-4 pb-2" aria-label="Заработано">
        <div className="flex items-baseline justify-between pb-3">
          <span className="text-[15px] font-semibold">Заработано</span>
          <span className="text-[28px] font-bold text-brand">+{result.xp} XP</span>
        </div>
        {result.xp > 0 && (
          <div className="flex justify-between border-t border-line py-2.5 text-[14px]">
            <span>{result.stepKind === "TEST" ? "Тест сдан с первого раза" : `Верные ответы · ${result.correct} × ${learning.lessonTest.xpPerCorrect}`}</span>
            <span className="font-semibold">+{result.xp} XP</span>
          </div>
        )}
        {result.xp === 0 && (
          <div className="flex justify-between border-t border-line py-2.5 text-[14px] text-t2">
            <span>{result.alreadyRewarded || !result.firstAttempt ? "Повторное прохождение" : "Тест не сдан"}</span>
            <span className="font-semibold">без XP</span>
          </div>
        )}
        <div className="flex flex-col gap-1.5 border-t border-line pt-3 pb-2">
          <div className="h-2 overflow-hidden rounded bg-hair">
            <div className="h-full rounded bg-brand" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex justify-between text-[13px]">
            {lv.levelNeed != null ? (
              <>
                <span className="font-semibold">
                  {formatInt(lv.levelXp)} / {formatInt(lv.levelNeed)} XP
                </span>
                <span className="text-t2">до уровня {lv.level + 1}</span>
              </>
            ) : (
              <span className="text-t2">Максимальный уровень</span>
            )}
          </div>
        </div>
      </section>

      {result.unlocked && (
        <section className="flex flex-col gap-3 rounded-3xl bg-brand px-4 pt-5 pb-4 text-white" role="status">
          <span className="text-[20px] leading-tight font-bold">Открыт новый класс бумаг!</span>
          <span className="text-[15px] leading-[1.45] opacity-95">{result.unlocked.message}</span>
          <Link href="/market/catalog" className="flex h-12 items-center justify-center rounded-2xl bg-white text-[15px] font-bold text-brand">
            Смотреть каталог
          </Link>
        </section>
      )}

      {result.hints.length > 0 && (
        <section className="flex flex-col gap-3 rounded-3xl bg-white p-4" aria-label="Что повторить">
          <span className="text-[18px] font-bold">Что повторить</span>
          {result.hints.map((h, k) => (
            <div key={k} className="flex flex-col gap-2">
              <span className="text-[15px]">{h.text}</span>
              <div className="flex flex-wrap gap-2">
                {h.steps.map((st) => (
                  <Link key={st.href} href={st.href} className="flex h-9 items-center rounded-[18px] bg-page px-3.5 text-[14px] font-semibold">
                    {st.title}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {levelPending && (
        <button type="button" className={primaryBtn} onClick={onLevel!}>
          Дальше
        </button>
      )}

      {result.passed && next && !levelPending && (
        <section className="flex flex-col gap-3 rounded-3xl bg-white p-4">
          <div className="flex flex-col gap-1">
            <span className="text-[16px] font-bold">Дальше: {next.title}</span>
            {bridge && <span className="text-[14px] leading-[1.4] text-t2">{bridge}</span>}
          </div>
          <Link href={next.href} className="flex h-[52px] items-center justify-center rounded-2xl bg-brand text-base font-bold text-white">
            Дальше
          </Link>
        </section>
      )}

      {!result.passed && (
        <>
          <button type="button" className={levelPending ? whiteBtn : primaryBtn} onClick={onRestart}>
            Пройти ещё раз
          </button>
          {lessonHref && (
            <Link href={lessonHref} className={whiteBtn}>
              Перечитать урок
            </Link>
          )}
        </>
      )}
      {wrong > 0 && (
        <button type="button" className={whiteBtn} onClick={onReview}>
          Разобрать ошибки
        </button>
      )}
      {!result.passed && next && (
        <Link href={next.href} className="flex h-12 items-center justify-center text-[15px] font-semibold">
          Перейти к следующему шагу
        </Link>
      )}
      <Link href="/learn" className="flex h-12 items-center justify-center text-[15px] font-semibold">
        На дорожку уроков
      </Link>
      <Disclaimer />
    </div>
  );
}

export function QuizRunner({ kind, slug, caption, lessonHref, next, bridge, hideRating }: Props) {
  const exam = kind === "EXAM";
  const [attempt, setAttempt] = useState<{ id: string; need: number; questions: Question[] } | null>(null);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [view, setView] = useState<"result" | "level" | "review">("result");
  const [levelSeen, setLevelSeen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Новая попытка: вопросы без верных ответов (setState — только в ответе сервера)
  const load = useCallback(
    () =>
      post<{ attemptId: string; need: number; questions: Question[] }>("/api/learning/attempts", { kind, slug }).then(
        (a) => setAttempt({ id: a.attemptId, need: a.need, questions: a.questions }),
        (e) => setError(e instanceof Error ? e.message : String(e)),
      ),
    [kind, slug],
  );

  useEffect(() => {
    void load();
  }, [load]);

  /** «Пересдать»: новая попытка, варианты перемешаны заново. */
  const restart = () => {
    setError(null);
    setResult(null);
    setAttempt(null);
    setIndex(0);
    setPicked(null);
    setChecked(null);
    setView("result");
    setLevelSeen(false);
    scrollAppToTop();
    void load();
  };

  if (error && !attempt) return <p className="rounded-3xl bg-white px-4 py-8 text-center text-sm text-t2">{error}</p>;
  if (!attempt) return <div className="h-72 animate-pulse rounded-3xl bg-white" />;

  if (result && view === "level") {
    return (
      <LevelUpScreen
        ups={result.levelUps}
        onDone={() => {
          setLevelSeen(true);
          setView("result");
        }}
      />
    );
  }

  if (result && view === "review") {
    const items = result.passed && exam ? result.review : result.review.filter((r) => !r.correct);
    return <Review items={items} onBack={() => setView("result")} title={result.passed && exam ? "Разбор ответов" : "Разбор ошибок"} />;
  }

  // ── Итоги теста шага (макеты «8.4 · Итоги теста», «8.5 · меньше 4») ──
  if (result && !exam) {
    return (
      <StepResult
        result={result}
        next={next}
        bridge={bridge}
        lessonHref={lessonHref}
        onRestart={restart}
        onReview={() => setView("review")}
        onLevel={levelSeen ? null : () => setView("level")}
      />
    );
  }

  // ── Итоги финального теста (макет «9.1 · Итоги экзамена») ──
  if (result) {
    const pct = Math.round((result.correct / result.total) * 100);
    const wrong = result.total - result.correct;
    const levelPending = result.levelUps.length > 0 && !levelSeen;
    const reviewLabel = exam && result.passed ? "Разобрать ответы" : "Разобрать ошибки";
    const nextLabel = exam && result.passed ? "Продолжить" : next ? "Дальше" : "К обучению";
    return (
      <div className="flex flex-col gap-4" data-testid="quiz-result">
        <div className="flex flex-col items-center gap-2.5 pt-2 text-center">
          <div
            className="relative size-[132px] rounded-full"
            style={{ background: `conic-gradient(${result.passed ? "#22c55e" : "#e9110b"} 0 ${pct}%, #ececE8 ${pct}% 100%)` }}
            role="img"
            aria-label={`Результат ${pct} процентов, ${result.correct} из ${result.total}. Порог сдачи — ${result.need} верных`}
          >
            <div className="absolute inset-3 flex flex-col items-center justify-center rounded-full bg-page">
              <span className="text-[34px] leading-none font-bold">{pct}%</span>
              <span className="mt-0.5 text-[12px] text-t2">
                {result.correct} из {result.total}
              </span>
            </div>
          </div>
          <h1 className="m-0 mt-2 text-[28px] leading-tight font-bold">{result.title}</h1>
          <span className="text-[16px] text-t2">{result.text}</span>
        </div>

        {(result.xp > 0 || result.rubliks > 0 || (result.coins ?? 0) > 0) && (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(100px,1fr))] gap-3" data-testid="result-rewards">
            {result.rubliks > 0 && (
              <div className="flex min-h-[104px] flex-col justify-between gap-1.5 rounded-3xl bg-brand p-4 text-white">
                <span className="text-[13px] font-medium opacity-85">Рублики на бирже</span>
                <span className="text-[24px] leading-none font-bold">+{formatInt(result.rubliks)}</span>
              </div>
            )}
            {(result.coins ?? 0) > 0 && (
              <div className="flex min-h-[104px] flex-col justify-between gap-1.5 rounded-3xl bg-violet p-4 text-white" data-testid="result-coins">
                <span className="text-[13px] font-medium">Монеты</span>
                <span className="flex items-center gap-2">
                  <CoinIcon size={28} />
                  <span className="text-[24px] leading-none font-bold">+{formatInt(result.coins ?? 0)}</span>
                </span>
              </div>
            )}
            {result.xp > 0 && (
              <div className={cn("flex min-h-[104px] flex-col justify-between gap-1.5 rounded-3xl p-4 text-white", (result.coins ?? 0) > 0 ? "bg-ink" : "bg-violet")}>
                <span className="text-[13px] font-medium">Опыт</span>
                <span className="text-[24px] leading-none font-bold">+{result.xp} XP</span>
              </div>
            )}
          </div>
        )}
        {(result.xp > 0 || result.rubliks > 0 || result.alreadyRewarded) && (
          <span className="-mt-1.5 px-1 text-[12px] leading-snug text-t2">
            {result.alreadyRewarded ? "Награда за этот шаг уже получена: XP начисляется только за первое прохождение." : "Награда начисляется только за первое прохождение."}
            {result.rubliks > 0 && (hideRating ? " Рублики — награда за учёбу." : " Рублики — награда за учёбу, в доходность рейтинга не входят.")}
            {(result.coins ?? 0) > 0 && " Монеты пригодятся в гардеробе."}
          </span>
        )}

        {result.unlocked && (
          <div className="flex flex-col gap-2 rounded-3xl bg-violet-soft p-4" role="status">
            <span className="text-[15px] font-bold text-violet">Открыт новый класс бумаг!</span>
            <span className="text-[15px]">{result.unlocked.message}</span>
            <Link href="/market/catalog" className="text-[15px] font-semibold text-brand">
              Открыть каталог
            </Link>
          </div>
        )}

        {result.opened.length > 0 && (
          <section className="rounded-3xl bg-white px-4 pt-4 pb-1" aria-label="Что открылось">
            <span className="text-[18px] font-bold">Что открылось</span>
            <ul className="m-0 mt-2 list-none p-0">
              {result.opened.map((u, k) => (
                <li key={k} className={cn("flex items-center gap-3 py-3", k > 0 && "border-t border-line")}>
                  <span
                    className={cn(
                      "flex size-10 flex-none items-center justify-center rounded-full text-[13px] font-bold",
                      u.type === "block" ? "bg-[#fce2e1] text-brand" : u.type === "practice" ? "bg-[#dcfce7] text-pos" : "bg-hair",
                    )}
                    aria-hidden
                  >
                    {u.type === "block" ? "Б" : u.type === "practice" ? "★" : "ОФ"}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[15px] font-semibold">{u.title}</span>
                    <span className="text-[13px] text-t2">{u.text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {result.hints.length > 0 && (
          <section className="flex flex-col gap-3 rounded-3xl bg-white p-4" aria-label="Что повторить">
            <span className="text-[18px] font-bold">Что повторить</span>
            {result.hints.map((h, k) => (
              <div key={k} className="flex flex-col gap-2">
                <span className="text-[15px]">{h.text}</span>
                <div className="flex flex-wrap gap-2">
                  {h.steps.map((s) => (
                    <Link key={s.href} href={s.href} className="flex h-9 items-center rounded-[18px] bg-page px-3.5 text-[14px] font-semibold">
                      {s.title}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </section>
        )}

        {result.passed && bridge && (
          <section className="flex flex-col gap-1.5 rounded-3xl bg-white p-4">
            <span className="text-[13px] font-semibold text-t2">Дальше{next ? ` · ${next.title}` : ""}</span>
            <span className="text-[15px] leading-snug">{bridge}</span>
          </section>
        )}

        <div className="flex flex-col gap-2">
          {levelPending && (
            <button type="button" className={primaryBtn} onClick={() => setView("level")}>
              Дальше
            </button>
          )}
          {!result.passed && (
            <button type="button" className={levelPending ? whiteBtn : primaryBtn} onClick={restart}>
              Пересдать
            </button>
          )}
          {result.passed && !levelPending && (
            <Link href={exam ? "/learn" : (next?.href ?? "/learn")} className={primaryBtn}>
              {nextLabel}
            </Link>
          )}
          {(wrong > 0 || (exam && result.passed)) && (
            <button type="button" className={whiteBtn} onClick={() => setView("review")}>
              {reviewLabel}
            </button>
          )}
          {!result.passed && lessonHref && (
            <Link href={lessonHref} className={whiteBtn}>
              Перечитать урок
            </Link>
          )}
          {!result.passed && next && !exam && (
            <Link href={next.href} className={whiteBtn}>
              Следующий шаг
            </Link>
          )}
          {result.passed && exam && (
            <button type="button" className={whiteBtn} onClick={restart}>
              Пересдать ради лучшего результата
            </button>
          )}
        </div>
        <Disclaimer />
      </div>
    );
  }

  // ── Вопрос ──
  const q = attempt.questions[index];
  const last = index === attempt.questions.length - 1;
  const answered = Boolean(checked);

  const answer = async () => {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      const c = await post<Checked>(`/api/learning/attempts/${attempt.id}/answers`, { questionId: q.id, optionId: picked });
      if (exam) await goNext();
      else {
        setChecked(c);
        companionSay(c.correct ? "correct" : "wrong");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  async function goNext() {
    if (!last) {
      setIndex((i) => i + 1);
      setPicked(null);
      setChecked(null);
      scrollAppToTop();
      return;
    }
    const r = await post<Result>(`/api/learning/attempts/${attempt!.id}/finish`);
    setResult(r);
    setView("result");
    scrollAppToTop();
  }

  const next_ = async () => {
    setBusy(true);
    setError(null);
    try {
      await goNext();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="-mt-2 flex items-center gap-3">
        <CloseLink label={exam ? "Выйти из теста" : "Закрыть"} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {exam ? (
            <div className="flex justify-between gap-2 text-[13px] font-medium">
              <span className="truncate font-bold text-brand">{caption}</span>
              <span className="whitespace-nowrap text-t2">
                {index + 1} из {attempt.questions.length}
              </span>
            </div>
          ) : (
            <span className="truncate text-[13px] font-medium text-t2">
              Вопрос {index + 1} из {attempt.questions.length}
            </span>
          )}
          <Segments total={attempt.questions.length} done={index + (answered ? 1 : 0)} current={!answered} />
        </div>
      </div>

      <fieldset className="m-0 mt-2 flex min-w-0 flex-col gap-4 border-0 p-0" disabled={answered || busy}>
        <legend className="sr-only">{caption}</legend>
        <h1 className="m-0 text-[24px] leading-[1.2] font-bold">{q.text}</h1>
        {q.image && (
          // eslint-disable-next-line @next/next/no-img-element -- локальная картинка из public/learning
          <img src={q.image} alt="" className="w-full rounded-2xl" />
        )}
        <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Варианты ответа">
          {q.options.map((o, k) => {
            const isPicked = picked === o.id;
            const isRight = checked?.correctOptionId === o.id;
            const isWrong = Boolean(checked && isPicked && !checked.correct);
            const tone = isRight ? "right" : isWrong ? "wrong" : isPicked && !checked ? "picked" : "idle";
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={isPicked}
                onClick={() => setPicked(o.id)}
                className={cn(
                  "flex min-h-[60px] w-full items-center gap-3 rounded-[18px] border-2 px-3.5 py-2.5 text-left text-base leading-[1.3] font-medium",
                  isRight ? "border-buy bg-[#f0fdf4]" : isWrong ? "border-[#b91c1c] bg-[#fef2f2]" : isPicked && !checked ? "border-brand bg-white" : "border-transparent bg-white",
                  checked && !isRight && !isWrong && "opacity-55",
                )}
              >
                <Letter k={k} tone={tone} />
                <span className="flex-1">{o.text}</span>
                {isRight && <IconCheck size={22} className="text-pos" />}
                {isWrong && <IconClose size={22} className="text-[#b91c1c]" />}
              </button>
            );
          })}
        </div>
      </fieldset>

      {exam && <span className="text-[13px] leading-snug text-t2">Правильные ответы покажем после теста.</span>}

      {checked && (
        <div className="flex flex-col gap-1.5 rounded-[20px] bg-white p-4" role="status">
          <span className={cn("text-base font-bold", checked.correct ? "text-pos" : "text-brand")}>{checked.correct ? "Верно!" : "Не совсем"}</span>
          {checked.explanation && <span className="text-[15px] leading-snug">{checked.explanation}</span>}
        </div>
      )}

      {error && (
        <p role="alert" className="m-0 text-sm text-neg">
          {error}
        </p>
      )}

      <BottomBar>
        {checked ? (
          <button type="button" className={primaryBtn} onClick={() => void next_()} disabled={busy}>
            {last ? "Узнать результат" : "Дальше"}
          </button>
        ) : (
          <button type="button" className={primaryBtn} onClick={() => void answer()} disabled={!picked || busy}>
            {exam && last ? "Завершить тест" : "Ответить"}
          </button>
        )}
      </BottomBar>
      <span className="sr-only" aria-live="polite">
        {checked ? (checked.correct ? "Верно" : "Неверно") : ""}
      </span>
      {!exam && <Disclaimer />}
    </div>
  );
}
