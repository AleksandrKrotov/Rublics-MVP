"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { IconCheck, IconClose } from "@/components/icons";
import { formatRub, plural } from "@/lib/format";
import { cn } from "@/lib/utils";

// Тест урока и экзамен блока: вопрос → «Ответить» → верный ответ и объяснение → … → итоги → (новый уровень).
// Верные ответы клиент не знает: каждый ответ проверяет сервер, итог и награды считает тоже он.

type Question = { id: string; text: string; image: string | null; options: { id: string; text: string }[] };
type Checked = { optionId: string; correct: boolean; correctOptionId: string; explanation: string | null };
type LevelUp = { level: number; title: string; frame: string | null; rubliks: number };
type Result = {
  kind: "TEST" | "EXAM";
  correct: number;
  total: number;
  passed: boolean;
  firstAttempt: boolean;
  xp: number;
  coins: number;
  rubliks: number;
  alreadyRewarded: boolean;
  unlocked: { assetClass: string; message: string } | null;
  levelUps: LevelUp[];
};

type Props = {
  kind: "TEST" | "EXAM";
  slug: string;
  /** Куда «Перечитать урок» (для теста). */
  lessonHref?: string;
  nextLessonHref?: string | null;
  passCorrect: number;
  passShare: number;
};

const FRAME: Record<string, string> = { bronze: "бронзовая", silver: "серебряная", gold: "золотая" };
const CLASS_HREF: Record<string, string> = { BOND: "/market/catalog", FUTURE: "/market/catalog", CURRENCY: "/market/catalog" };

async function post<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message ?? "Не получилось. Попробуй ещё раз.");
  return data as T;
}

const primary = "flex h-[52px] w-full items-center justify-center rounded-2xl bg-ink text-base font-bold text-white disabled:opacity-40";
const secondary = "flex h-[52px] w-full items-center justify-center rounded-2xl bg-white text-base font-bold text-ink";

export function QuizRunner({ kind, slug, lessonHref, nextLessonHref, passCorrect, passShare }: Props) {
  const [attempt, setAttempt] = useState<{ id: string; title: string; questions: Question[] } | null>(null);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [score, setScore] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [showLevel, setShowLevel] = useState(false);
  const [levelSeen, setLevelSeen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Новая попытка: вопросы без верных ответов (setState — только в ответе сервера)
  const load = useCallback(
    () =>
      post<{ attemptId: string; title: string; questions: Question[] }>("/api/learning/attempts", { kind, slug }).then(
        (a) => setAttempt({ id: a.attemptId, title: a.title, questions: a.questions }),
        (e) => setError(e instanceof Error ? e.message : String(e)),
      ),
    [kind, slug],
  );

  useEffect(() => {
    void load();
  }, [load]);

  /** «Пройти ещё раз». */
  const start = () => {
    setError(null);
    setResult(null);
    setIndex(0);
    setPicked(null);
    setChecked(null);
    setScore(0);
    setShowLevel(false);
    setLevelSeen(false);
    void load();
  };

  if (error && !attempt) return <p className="rounded-[20px] bg-white px-4 py-8 text-center text-sm text-t2">{error}</p>;
  if (!attempt) return <div className="h-72 animate-pulse rounded-[20px] bg-white" />;

  // ── Новый уровень — отдельный экран после итогов ──
  if (result && showLevel && result.levelUps.length > 0) {
    const top = result.levelUps.at(-1)!;
    const frames = result.levelUps.filter((u) => u.frame);
    const rub = result.levelUps.reduce((s, u) => s + u.rubliks, 0);
    return (
      <div className="flex flex-col items-center gap-5 rounded-3xl bg-white px-4 py-8 text-center" role="dialog" aria-label="Новый уровень">
        <span className="text-[13px] font-semibold tracking-wide text-violet uppercase">Новый уровень!</span>
        <span className="flex size-28 items-center justify-center rounded-full bg-violet text-[48px] font-bold text-white">{top.level}</span>
        <div className="flex flex-col gap-1">
          <span className="text-[24px] font-bold">{top.title}</span>
          <span className="text-sm text-t2">Уровень {top.level}</span>
        </div>
        {(frames.length > 0 || rub > 0) && (
          <div className="flex w-full flex-col gap-2 rounded-2xl bg-page p-4 text-left text-[15px]">
            <span className="text-[13px] font-semibold text-t2">Награда</span>
            {frames.map((u) => (
              <span key={u.level} className="font-semibold">Рамка аватара: {FRAME[u.frame!] ?? u.frame}</span>
            ))}
            {rub > 0 && <span className="font-semibold text-pos">+{formatRub(rub, { decimals: 0 })} на счёт</span>}
          </div>
        )}
        <button
          type="button"
          className={primary}
          onClick={() => {
            setShowLevel(false);
            setLevelSeen(true);
          }}
        >
          Продолжить
        </button>
      </div>
    );
  }

  // ── Итоги ──
  if (result) {
    const retry = !result.passed;
    const title = kind === "EXAM" ? (result.passed ? "Экзамен сдан!" : "Экзамен не сдан") : result.passed ? "Тест пройден!" : "Почти получилось";
    const levelPending = result.levelUps.length > 0 && !levelSeen;
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-center gap-3 rounded-3xl bg-white px-4 py-6 text-center">
          <span className="text-[13px] font-medium text-t2">{attempt.title}</span>
          <span className="text-[24px] font-bold">{title}</span>
          <span className="text-[44px] leading-none font-bold">
            {result.correct} <span className="text-[22px] font-semibold text-t2">из {result.total}</span>
          </span>
          <div className="flex flex-wrap justify-center gap-2">
            {result.xp > 0 && <span className="rounded-xl bg-violet-soft px-3 py-1.5 text-[15px] font-bold text-violet">+{result.xp} XP</span>}
            {result.rubliks > 0 && (
              <span className="rounded-xl bg-[#dcfce7] px-3 py-1.5 text-[15px] font-bold text-pos">+{formatRub(result.rubliks, { decimals: 0 })}</span>
            )}
            {result.coins > 0 && (
              <span className="rounded-xl bg-page px-3 py-1.5 text-[15px] font-bold">
                +{result.coins} {plural(result.coins, ["монета", "монеты", "монет"])}
              </span>
            )}
          </div>
          {result.alreadyRewarded && (
            <span className="text-[13px] text-t2">Результат не лучше прошлого — новых наград нет. XP доначисляется, только если ответить лучше.</span>
          )}
          {retry && (
            <span className="text-sm text-t2">
              {kind === "EXAM"
                ? `Для сдачи нужно ${Math.round(passShare * 100)}% верных ответов. Попыток сколько угодно.`
                : `Для сдачи нужно ${passCorrect} верных из ${result.total}. Попыток сколько угодно.`}
            </span>
          )}
        </div>

        {result.unlocked && (
          <div className="flex flex-col gap-2 rounded-[20px] bg-violet-soft p-4" role="status">
            <span className="text-[15px] font-bold text-violet">Открыт новый класс бумаг!</span>
            <span className="text-[15px]">{result.unlocked.message}</span>
            <Link href={CLASS_HREF[result.unlocked.assetClass] ?? "/market/catalog"} className="text-[15px] font-semibold text-brand">
              Открыть каталог
            </Link>
          </div>
        )}
        {kind === "EXAM" && result.rubliks > 0 && (
          <div className="flex flex-col gap-1 rounded-[20px] bg-white p-4">
            <span className="text-[15px] font-bold">Рублики уже на счёте</span>
            <span className="text-sm text-t2">Это награда за экзамен — в доходность рейтинга не входит. Загляни на биржу и попробуй применить знания.</span>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {levelPending ? (
            <button type="button" className={primary} onClick={() => setShowLevel(true)}>
              Дальше
            </button>
          ) : null}
          {retry && (
            <>
              <button type="button" className={levelPending ? secondary : primary} onClick={start}>
                Пройти ещё раз
              </button>
              {lessonHref && (
                <Link href={lessonHref} className={secondary}>
                  Перечитать урок
                </Link>
              )}
            </>
          )}
          {nextLessonHref && (
            <Link href={nextLessonHref} className={retry || levelPending ? secondary : primary}>
              Следующий урок
            </Link>
          )}
          <Link href="/learn" className={secondary}>
            К обучению
          </Link>
        </div>
      </div>
    );
  }

  // ── Вопрос ──
  const q = attempt.questions[index];
  const last = index === attempt.questions.length - 1;

  const answer = async () => {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      const c = await post<Checked>(`/api/learning/attempts/${attempt.id}/answers`, { questionId: q.id, optionId: picked });
      setChecked(c);
      if (c.correct) setScore((s) => s + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const next = async () => {
    if (!last) {
      setIndex((i) => i + 1);
      setPicked(null);
      setChecked(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await post<Result>(`/api/learning/attempts/${attempt.id}/finish`);
      setResult(r);
      setShowLevel(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex justify-between text-[13px] font-medium text-t2">
          <span>
            Вопрос {index + 1} из {attempt.questions.length}
          </span>
          <span>Верно: {score}</span>
        </div>
        <div className="flex gap-1" aria-hidden>
          {attempt.questions.map((x, i) => (
            <div key={x.id} className={cn("h-1.5 flex-1 rounded-full", i < index || (i === index && checked) ? "bg-ink" : "bg-hair")} />
          ))}
        </div>
      </div>

      <fieldset className="m-0 flex flex-col gap-3 rounded-[20px] border-0 bg-white p-4" disabled={Boolean(checked) || busy}>
        <legend className="sr-only">Вопрос {index + 1}</legend>
        <p className="m-0 text-[17px] leading-snug font-bold">{q.text}</p>
        {q.image && (
          // eslint-disable-next-line @next/next/no-img-element -- локальная картинка из public/learning
          <img src={q.image} alt="" className="w-full rounded-2xl" />
        )}
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Варианты ответа">
          {q.options.map((o) => {
            const isPicked = picked === o.id;
            const isCorrect = checked?.correctOptionId === o.id;
            const isWrong = checked && isPicked && !checked.correct;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={isPicked}
                onClick={() => setPicked(o.id)}
                className={cn(
                  "flex min-h-[52px] items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-[15px] font-medium",
                  checked
                    ? isCorrect
                      ? "border-pos bg-[#dcfce7]"
                      : isWrong
                        ? "border-neg bg-[#fee2e2]"
                        : "border-transparent bg-page text-t2"
                    : isPicked
                      ? "border-ink bg-white"
                      : "border-transparent bg-page",
                )}
              >
                <span className="flex-1">{o.text}</span>
                {checked && isCorrect && <IconCheck size={20} className="text-pos" />}
                {isWrong && <IconClose size={20} className="text-neg" />}
              </button>
            );
          })}
        </div>
      </fieldset>

      {checked && (
        <div className={cn("flex flex-col gap-1 rounded-[20px] p-4", checked.correct ? "bg-[#dcfce7]" : "bg-[#fee2e2]")} role="status">
          <span className={cn("text-[15px] font-bold", checked.correct ? "text-pos" : "text-neg")}>
            {checked.correct ? "Верно!" : "Неверно"}
          </span>
          {checked.explanation && <span className="text-[15px] leading-snug">{checked.explanation}</span>}
        </div>
      )}

      {error && <p role="alert" className="m-0 text-sm text-neg">{error}</p>}

      {checked ? (
        <button type="button" className={primary} onClick={() => void next()} disabled={busy}>
          {last ? "Итоги" : "Дальше"}
        </button>
      ) : (
        <button type="button" className={primary} onClick={() => void answer()} disabled={!picked || busy}>
          Ответить
        </button>
      )}
    </div>
  );
}
