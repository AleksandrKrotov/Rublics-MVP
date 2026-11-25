"use client";

// Полноэкранная сторис-новость — макет «7.1 · Новость — сторис».
// Полоски прогресса, автопереход (через animationend полоски), тап справа — дальше, слева — назад,
// удержание — пауза, Esc — закрыть, стрелки — листать. «Уменьшить движение» — без автоперехода.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { IconChevronRight, IconClose } from "@/components/icons";

export type StoryItem = {
  slug: string;
  title: string;
  story: string;
  label: string;
  bg: string;
  date: string;
  hasArticle: boolean;
};

/** Сколько показывается одна сторис до автоперехода. */
const STORY_MS = 7000;
/** Дольше — это удержание (пауза), а не тап. */
const HOLD_MS = 350;

export function StoryViewer({
  stories,
  startIndex,
  closeHref,
  query,
}: {
  stories: StoryItem[];
  startIndex: number;
  closeHref: string;
  /** «?secid=SBER» — листать только новости бумаги. */
  query: string;
}) {
  const router = useRouter();
  const [i, setI] = useState(startIndex);
  const [paused, setPaused] = useState(false);
  const downAt = useRef(0);
  const longPress = useRef(false);
  const cur = stories[i];

  const close = useCallback(() => router.replace(closeHref), [router, closeHref]);
  const next = useCallback(() => {
    if (i >= stories.length - 1) close();
    else setI(i + 1);
  }, [i, stories.length, close]);
  const prev = useCallback(() => setI(Math.max(0, i - 1)), [i]);

  // Отметка «просмотрено» — один раз на сторис за показ (сервер всё равно хранит одну запись)
  const sent = useRef(new Set<string>());
  useEffect(() => {
    if (sent.current.has(cur.slug)) return;
    sent.current.add(cur.slug);
    void fetch(`/api/news/${encodeURIComponent(cur.slug)}/view`, { method: "POST" }).catch(() => {});
  }, [cur.slug]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, next, prev]);

  const press = {
    onPointerDown: () => {
      downAt.current = Date.now();
      longPress.current = false;
      setPaused(true);
    },
    onPointerUp: () => {
      longPress.current = Date.now() - downAt.current > HOLD_MS;
      setPaused(false);
    },
    onPointerCancel: () => setPaused(false),
    onPointerLeave: () => setPaused(false),
  };
  const tap = (go: () => void) => () => {
    if (longPress.current) {
      longPress.current = false;
      return;
    }
    go();
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden text-white"
      style={{ background: cur.bg, letterSpacing: "-0.02em" }}
      data-testid="story"
      data-slug={cur.slug}
    >
      <div className="relative mx-auto flex h-full max-w-md flex-col">
        <div className="absolute top-24 bottom-[150px] left-0 z-[1] w-[35%]">
          <button type="button" aria-label="Предыдущая история" className="size-full outline-none" onClick={tap(prev)} {...press} />
        </div>
        <div className="absolute top-24 right-0 bottom-[150px] left-[35%] z-[1]">
          <button type="button" aria-label="Следующая история" className="size-full outline-none" onClick={tap(next)} {...press} />
        </div>

        <div className="pointer-events-none relative z-[2] flex flex-col gap-4 px-4 pt-[max(16px,env(safe-area-inset-top))]">
          <div className="flex gap-1" aria-label={`История ${i + 1} из ${stories.length}`} role="progressbar" aria-valuemin={1} aria-valuemax={stories.length} aria-valuenow={i + 1}>
            {stories.map((s, k) => (
              <div key={s.slug} className="h-[3px] flex-1 overflow-hidden rounded-sm bg-white/35">
                {k < i && <div className="h-full w-full bg-white" />}
                {k === i && (
                  <div
                    key={`${cur.slug}-${i}`}
                    className="story-fill h-full bg-white"
                    style={{ animationDuration: `${STORY_MS}ms`, animationPlayState: paused ? "paused" : "running" }}
                    onAnimationEnd={next}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between">
            <span className="flex h-7 items-center rounded-[14px] bg-white px-3 text-[13px] font-semibold text-black">{cur.label}</span>
            <Link
              href={closeHref}
              replace
              aria-label="Закрыть"
              className="pointer-events-auto flex size-11 items-center justify-center rounded-full bg-white/[.18]"
            >
              <IconClose />
            </Link>
          </div>
        </div>

        <div className="pointer-events-none relative z-[2] flex flex-1 flex-col justify-end gap-4 px-6 pb-6">
          <span className="text-sm font-medium opacity-85">{cur.date}</span>
          <h1 className="m-0 text-[32px] leading-[1.15] font-bold">{cur.title}</h1>
          <p className="m-0 text-lg leading-[1.45]">{cur.story}</p>
        </div>

        <div className="relative z-[2] flex min-h-28 flex-col justify-end gap-3 px-4 pb-[max(36px,calc(env(safe-area-inset-bottom)+16px))]">
          {cur.hasArticle ? (
            <Link
              href={`/news/${cur.slug}/article${query}`}
              className="flex h-14 items-center justify-center gap-2 rounded-[18px] bg-white text-base font-bold text-black"
            >
              Читать полностью
              <IconChevronRight size={20} />
            </Link>
          ) : (
            <span className="text-center text-sm opacity-85">Короткая новость: подробного разбора нет</span>
          )}
        </div>
      </div>
    </div>
  );
}
