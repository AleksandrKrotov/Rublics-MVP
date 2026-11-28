"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  levelResult,
  onboardingQuestions,
  routeResult,
  type KnowledgeLevel,
  type Route,
} from "@/content/onboarding-test";
import { computeLevel, computeRoute, type Answers } from "@/lib/onboarding/scoring";
import { saveOnboarding } from "./actions";

const TOTAL = onboardingQuestions.length;

export function OnboardingTest() {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [phase, setPhase] = useState<"questions" | "result">("questions");

  const question = onboardingQuestions[index];
  const selected = answers[question.id] ?? null;

  function next() {
    if (index < TOTAL - 1) setIndex(index + 1);
    else setPhase("result");
  }

  if (phase === "result") {
    return <ResultScreen answers={answers} onBack={() => setPhase("questions")} />;
  }

  return (
    <div className="flex flex-1 flex-col">
      {/* Прогресс */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Вопрос {index + 1} из {TOTAL}
          </span>
          {!question.required && <span>можно пропустить</span>}
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={TOTAL}
          aria-valuenow={index + 1}
          aria-label="Прогресс теста"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-300"
            style={{ width: `${((index + 1) / TOTAL) * 100}%` }}
          />
        </div>
      </div>

      <h1 className="mt-8 font-heading text-2xl font-semibold leading-tight tracking-tight">
        {question.text}
      </h1>

      <div role="radiogroup" aria-label={question.text} className="mt-6 space-y-3">
        {question.options.map((option) => {
          const checked = selected === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => setAnswers((a) => ({ ...a, [question.id]: option.id }))}
              className={cn(
                "flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-base transition-colors",
                "outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                checked
                  ? "border-primary bg-primary/10"
                  : "border-border bg-card hover:border-primary/40",
              )}
            >
              <span className="flex-1 leading-snug">{option.text}</span>
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border-2",
                  checked ? "border-primary bg-primary text-primary-foreground" : "border-border",
                )}
                aria-hidden
              >
                {checked && <Check className="size-4" strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-auto space-y-2 pt-8">
        <div className="flex gap-3">
          <Button
            variant="outline"
            className="h-12 flex-1 text-base"
            disabled={index === 0}
            onClick={() => setIndex(index - 1)}
          >
            Назад
          </Button>
          <Button className="h-12 flex-[2] text-base" disabled={!selected} onClick={next}>
            Продолжить
          </Button>
        </div>
        {!question.required && (
          <Button
            variant="ghost"
            className="h-11 w-full"
            onClick={() => {
              setAnswers((a) => ({ ...a, [question.id]: null }));
              next();
            }}
          >
            Пропустить
          </Button>
        )}
      </div>
    </div>
  );
}

const LEVEL_ORDER: KnowledgeLevel[] = ["BEGINNER", "INTERMEDIATE", "ADVANCED"];
const ROUTE_ORDER: Route[] = ["CALM", "FAST", "DEEP"];

function ResultScreen({ answers, onBack }: { answers: Answers; onBack: () => void }) {
  const [route, setRoute] = useState<Route>(() => computeRoute(answers));
  const [level, setLevel] = useState<KnowledgeLevel>(() => computeLevel(answers));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-1 flex-col">
      <p className="text-sm font-semibold tracking-wide text-primary">Готово!</p>

      <section className="mt-4 space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Твой маршрут на старте</h2>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="font-heading text-2xl font-semibold">{routeResult[route].title}</p>
          <p className="mt-2 leading-relaxed text-muted-foreground">{routeResult[route].text}</p>
        </div>
        <Choice
          label="Выбрать другой маршрут"
          options={ROUTE_ORDER.map((r) => ({ value: r, label: routeResult[r].title }))}
          value={route}
          onChange={setRoute}
        />
      </section>

      <section className="mt-8 space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Твой уровень знаний</h2>
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="font-heading text-2xl font-semibold">{levelResult[level].title}</p>
          <p className="mt-1 font-medium">{levelResult[level].headline}</p>
          <p className="mt-2 leading-relaxed text-muted-foreground">{levelResult[level].text}</p>
        </div>
        <Choice
          label="Выбрать другой уровень"
          options={LEVEL_ORDER.map((l) => ({ value: l, label: levelResult[l].title }))}
          value={level}
          onChange={setLevel}
        />
      </section>

      <p className="mt-6 text-sm text-muted-foreground">
        Маршрут влияет на формат заданий, уровень — на сложность уроков и миссий. Это не оценка
        тебя: по мере прогресса всё подстроится, а поменять можно в профиле.
      </p>

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="mt-auto space-y-2 pt-8">
        <Button
          className="h-12 w-full text-base"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const result = await saveOnboarding({
                answers: normalize(answers),
                chosenLevel: level,
                chosenRoute: route,
                next: new URLSearchParams(window.location.search).get("next"),
              });
              if (result && !result.ok) setError(result.error);
            })
          }
        >
          {pending ? "Сохраняем…" : "Начать"}
        </Button>
        <Button variant="ghost" className="h-11 w-full" disabled={pending} onClick={onBack}>
          Вернуться к вопросам
        </Button>
      </div>
    </div>
  );
}

/** Только известные вопросы; пропущенные — null. */
function normalize(answers: Answers): Record<string, string | null> {
  return Object.fromEntries(onboardingQuestions.map((q) => [q.id, answers[q.id] ?? null]));
}

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-full border px-3 py-1.5 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            o.value === value
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
