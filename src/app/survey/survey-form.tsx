"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { surveyQuestions } from "@/content/onboarding-survey";
import { togglePick } from "@/lib/onboarding/survey";
import { MY_ROUTE_HREF } from "@/lib/onboarding/links";
import { cn } from "@/lib/utils";
import { skipSurvey, submitSurvey } from "./actions";

const LETTERS = ["А", "Б", "В", "Г"];
const N = surveyQuestions.length;

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round]" aria-hidden>
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

const roundBtn = "flex size-11 flex-none items-center justify-center rounded-full bg-white";

/** Вступительный опрос (макеты «0.1.1»–«0.1.7»): 7 вопросов, один экран на вопрос, «Пропустить». */
export function SurveyForm({ again, next }: { again: boolean; next: string | null }) {
  const [qi, setQi] = useState(0);
  const [picks, setPicks] = useState<number[][]>(() => surveyQuestions.map(() => []));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const q = surveyQuestions[qi];
  const cur = picks[qi];
  const hasSel = cur.length > 0;
  const last = qi === N - 1;

  const run = (fn: () => Promise<{ ok: false; error: string } | undefined | void>) => {
    setError(null);
    startTransition(async () => {
      const res = await fn();
      if (res && !res.ok) setError(res.error);
    });
  };

  const onNext = () => {
    if (!hasSel || pending) return;
    if (!last) {
      setQi(qi + 1);
      return;
    }
    run(() => submitSurvey({ picks, next, again }));
  };

  return (
    <div className="flex min-h-app flex-col bg-page" data-testid="survey">
      <div className="flex flex-none items-center gap-3 px-4 pt-4">
        {qi > 0 ? (
          <button type="button" onClick={() => setQi(qi - 1)} aria-label="Предыдущий вопрос" className={roundBtn}>
            <BackIcon />
          </button>
        ) : again ? (
          <Link href={MY_ROUTE_HREF} aria-label="Назад к маршруту" className={roundBtn}>
            <BackIcon />
          </Link>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-[13px] font-medium text-t2" data-testid="survey-counter">
            Вопрос {qi + 1} из {N}
          </span>
          <div className="flex gap-1" aria-hidden>
            {surveyQuestions.map((_, k) => (
              <i key={k} className={cn("h-1 flex-1 rounded-sm", k < qi ? "bg-brand" : k === qi ? "bg-[#f4908c]" : "bg-tabline")} />
            ))}
          </div>
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => skipSurvey({ next, again }))}
          className="flex min-h-11 flex-none items-center pr-1 pl-2 text-[15px] font-semibold text-[#3d3d3d]"
        >
          Пропустить
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-5 px-4 pt-6 pb-5">
        <h1 className="text-[26px] leading-[1.18] font-bold tracking-[-0.02em]">{q.title}</h1>
        <div className={cn("flex flex-col", q.options.length > 6 ? "gap-2" : "gap-2.5")} role="group" aria-label={q.title}>
          {q.options.map((text, k) => {
            const on = cur.includes(k);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() => setPicks((p) => p.map((v, i) => (i === qi ? togglePick(qi, v, k) : v)))}
                className={cn(
                  "flex min-h-[58px] w-full items-center gap-3 rounded-[18px] border-2 px-3.5 py-2.5 text-left text-base leading-[1.3] font-medium",
                  on ? "border-brand bg-[#fff5f4]" : "border-transparent bg-white",
                )}
              >
                {q.multi ? (
                  <span
                    className={cn(
                      "flex size-[26px] flex-none items-center justify-center rounded-lg border-2",
                      on ? "border-brand bg-brand" : "border-[#bdbdb8] bg-white",
                    )}
                  >
                    <svg viewBox="0 0 24 24" className={cn("size-4 fill-none stroke-white stroke-[3] [stroke-linecap:round] [stroke-linejoin:round]", !on && "opacity-0")} aria-hidden>
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  </span>
                ) : (
                  <span
                    className={cn(
                      "flex size-8 flex-none items-center justify-center rounded-full text-sm font-bold",
                      on ? "bg-brand text-white" : "bg-page text-ink",
                    )}
                  >
                    {LETTERS[k]}
                  </span>
                )}
                <span className="flex-1">{text}</span>
              </button>
            );
          })}
        </div>
        {error && (
          <p role="alert" className="text-sm font-medium text-brand">
            {error}
          </p>
        )}
      </div>

      <div className="sticky bottom-0 flex-none border-t border-hair bg-white px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1.75rem)]">
        <button
          type="button"
          onClick={onNext}
          disabled={!hasSel || pending}
          className={cn("h-14 w-full rounded-[18px] text-base font-bold", hasSel ? "bg-brand text-white" : "bg-hair text-t2")}
        >
          {last ? "Узнать результат" : "Продолжить"}
        </button>
      </div>
    </div>
  );
}
