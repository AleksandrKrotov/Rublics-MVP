"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { IconCheck, IconTimer, IconTrophy } from "@/components/icons";
import { cn } from "@/lib/utils";

// Дорожка «Тропа» (макет «8»): змейка шагов блока. Плашка шага открывается только по нажатию на шаг
// и закрывается повторным нажатием, нажатием вне неё или Esc. При первом заходе текущий шаг один раз подсвечивается.

export type TrailKind = "LESSON" | "TEST" | "QUEST" | "EXAM";
/** passed — пройден, open — открыт (текущий или с несданным тестом), locked — откроется позже, soon — «Скоро». */
export type TrailState = "passed" | "open" | "locked" | "soon";

export type TrailNode = {
  key: string;
  kind: TrailKind;
  state: TrailState;
  /** Номер урока на узле. */
  n: number;
  current: boolean;
  /** Начат ли шаг: «Продолжить» вместо «Начать». */
  started: boolean;
  label: string;
  /** Подпись рядом с узлом: результат, награда или «Скоро». */
  sub: string;
  /** Награда — в плашке закрытого шага. */
  reward: string;
  /** Почему закрыт — в плашке закрытого шага. */
  lockedText: string;
  href: string | null;
};

const OFFSETS = [0, 59, 84, 59, 0, -59, -84, -59]; // смещения от центра в px макета (ширина 329)
const W = 329;
const STEP_Y = 96;
const CARD_GAP = 12;
const CARD_H = { action: 122, info: 76 };
const HINT_KEY = "rublics:trail-hint";

function nodeShape(node: TrailNode) {
  const { kind, state, n, current } = node;
  const done = state === "passed";
  const locked = state === "locked" || state === "soon";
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
    return (
      <span className={cn("flex size-[68px] items-center justify-center bg-brand text-[26px] font-bold text-white shadow-[0_0_0_6px_#fce2e1]", round)}>
        {kind === "LESSON" ? n : kind === "EXAM" ? <IconTrophy size={30} /> : <IconTimer size={28} />}
      </span>
    );
  if (done)
    return (
      <span className={cn("flex size-[60px] items-center justify-center bg-buy text-ink", round)}>
        <IconCheck size={28} />
      </span>
    );
  if (locked)
    return (
      <span className={cn("flex size-[60px] items-center justify-center bg-hair text-[22px] font-bold text-t2", round, state === "soon" && "border-2 border-dashed border-[#d4d4cf] bg-transparent")}>
        {kind === "LESSON" ? n : kind === "EXAM" ? <IconTrophy size={26} /> : <IconTimer size={26} />}
      </span>
    );
  // открыт, но не текущий (урок с несданным тестом)
  return <span className={cn("flex size-[60px] items-center justify-center border-2 border-hair bg-white text-[22px] font-bold", round)}>{kind === "LESSON" ? n : <IconTimer size={26} />}</span>;
}

/** Текст кнопки в плашке; null — плашка без кнопки. */
function actionText(node: TrailNode) {
  if (!node.href || node.state === "locked" || node.state === "soon") return null;
  if (node.state === "passed") return "Повторить";
  return node.started ? "Продолжить" : "Начать";
}

export function Trail({ nodes }: { nodes: TrailNode[] }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const hintRef = useRef<HTMLSpanElement>(null);
  const baseId = useId();

  // Нажатие вне плашки и узлов или Esc — закрыть
  useEffect(() => {
    if (!openKey) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest("[data-trail-interactive]")) setOpenKey(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenKey(null);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openKey]);

  // Первый заход: один раз подсветить текущий шаг (плашку не открываем)
  useEffect(() => {
    try {
      if (!hintRef.current || localStorage.getItem(HINT_KEY)) return;
      localStorage.setItem(HINT_KEY, "1");
      hintRef.current.classList.add("trail-hint");
    } catch {
      // приватный режим без localStorage — без подсветки
    }
  }, []);

  // Раскладка: под открытой плашкой следующие шаги сдвигаются вниз
  const laid: { node: TrailNode; size: number; open: boolean; cardH: number; x: number; y: number }[] = [];
  for (const [i, node] of nodes.entries()) {
    const prev = laid.at(-1);
    const y = prev ? prev.y + STEP_Y + (prev.open ? prev.cardH + CARD_GAP - 2 : 0) : 36;
    const open = openKey === node.key;
    laid.push({ node, size: node.current ? 68 : 60, open, cardH: actionText(node) ? CARD_H.action : CARD_H.info, x: W / 2 + OFFSETS[i % OFFSETS.length], y });
  }
  const last = laid.at(-1);
  const height = last ? last.y + (last.open ? last.size / 2 + CARD_GAP + last.cardH + 8 : 60) : 60;

  const seg = (a: (typeof laid)[number], b: (typeof laid)[number]) => {
    const mid = (a.y + b.y) / 2;
    return `M${a.x} ${a.y} C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y}`;
  };
  const curIndex = nodes.findIndex((n) => n.current);
  const firstLocked = nodes.findIndex((n) => n.state === "locked" || n.state === "soon");
  const doneUpTo = curIndex >= 0 ? curIndex : firstLocked >= 0 ? firstLocked - 1 : nodes.length - 1;
  const solid: string[] = [];
  const dashed: string[] = [];
  for (let i = 1; i < laid.length; i++) (i <= doneUpTo ? solid : dashed).push(seg(laid[i - 1], laid[i]));
  const pct = (x: number) => `${(x / W) * 100}%`;

  return (
    <div className="relative mx-auto w-full max-w-[329px]" style={{ height }}>
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
        <path d={dashed.join(" ")} fill="none" stroke="#d4d4cf" strokeWidth={4} strokeDasharray="2 10" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <path d={solid.join(" ")} fill="none" stroke="#22c55e" strokeWidth={5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <ol className="m-0 list-none p-0">
        {laid.map(({ node, size, open, x, y: ny }) => {
          const right = x <= W / 2; // подпись справа от узла, если он слева или в центре
          const cardId = `${baseId}-${node.key}`;
          const locked = node.state === "locked" || node.state === "soon";
          const action = actionText(node);
          return (
            <li key={node.key} data-testid={`trail-${node.key}`} data-locked={locked ? "true" : "false"} data-state={node.state}>
              <div className="absolute z-[2]" style={{ left: `calc(${pct(x)} - ${size / 2}px)`, top: ny - size / 2 }}>
                <button
                  type="button"
                  data-trail-interactive
                  data-testid={node.current ? "current-step" : undefined}
                  aria-expanded={open}
                  aria-controls={open ? cardId : undefined}
                  aria-label={`${node.label}: ${node.sub}${locked && node.state === "locked" ? " (закрыто)" : ""}`}
                  onClick={() => setOpenKey(open ? null : node.key)}
                  className="flex cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span ref={node.current ? hintRef : undefined} className="flex items-center justify-center rounded-full" style={{ width: size, height: size }}>
                    {nodeShape(node)}
                  </span>
                </button>
              </div>
              {!open && (
                <div
                  className={cn("absolute flex w-[42%] flex-col gap-0.5", right ? "text-left" : "items-end text-right")}
                  style={right ? { left: `calc(${pct(x)} + ${size / 2 + 12}px)`, top: ny - 24 } : { right: `calc(${pct(W - x)} + ${size / 2 + 12}px)`, top: ny - 24 }}
                  aria-hidden
                >
                  <span className={cn("text-[14px] leading-tight font-semibold", locked && "text-t2")}>{node.label}</span>
                  <span className="text-[12px] leading-tight text-t2">{node.sub}</span>
                </div>
              )}
              {open && (
                <div
                  id={cardId}
                  role="region"
                  aria-label={node.label}
                  data-trail-interactive
                  data-testid="trail-card"
                  data-state={node.state}
                  className={cn(
                    "absolute inset-x-4 z-[3] flex flex-col justify-between gap-2 rounded-[20px] p-3.5",
                    locked ? "bg-hair" : "bg-[#fce2e1]",
                  )}
                  style={{ top: ny + size / 2 + CARD_GAP, minHeight: action ? CARD_H.action : CARD_H.info }}
                >
                  <span aria-hidden className={cn("absolute -top-[7px] size-3.5 rotate-45 rounded-[3px]", locked ? "bg-hair" : "bg-[#fce2e1]")} style={{ left: `calc(${pct(x)} - 16px - 7px)` }} />
                  <span className="flex flex-col gap-0.5">
                    <span className={cn("text-base font-bold", locked && "text-t2")}>{node.label}</span>
                    {node.state === "soon" ? (
                      <span className="text-[13px] text-t2">Скоро</span>
                    ) : node.state === "locked" ? (
                      <>
                        <span className="text-[13px] text-t2">{node.reward}</span>
                        <span className="text-[13px] text-t2">{node.lockedText}</span>
                      </>
                    ) : (
                      <span className="text-[13px] text-[#3d3d3d]">{node.sub}</span>
                    )}
                  </span>
                  {action && node.href && (
                    <Link href={node.href} className="flex h-11 items-center justify-center rounded-[22px] bg-brand text-[15px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {action}
                    </Link>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
