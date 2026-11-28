// «Прочность портфеля» (1–5 звёзд) — профиль, макеты «13» и «13.2». Чистые функции, числа — portfolioStrength в economy.ts.
//
// Правила:
//  - направление — отрасль компании (акции; без отрасли — отдельное направление «Без отрасли»),
//    все облигации — одно направление «Облигации»; другие классы — по названию класса;
//  - доли — от стоимости бумаг (свободные рублики и «в заявках» не считаются);
//  - звёзд по числу направлений: 1 → 1, 2 → 2, 3 → 3, 4 и больше → 4;
//  - больше половины в одном направлении → не выше 2 звёзд;
//  - 5 звёзд: не меньше 4 направлений и в самом крупном не больше трети;
//  - бумаг нет → оценки нет (null), на экране подсказка.

import { portfolioStrength as cfg } from "@/config/economy";
import { CLASS_LABELS } from "@/lib/portfolio/analytics-math";
import type { InstrumentType } from "@/generated/prisma/client";

export type StrengthHolding = { type: InstrumentType; sector: string | null; value: number };
export type Direction = { label: string; value: number; share: number };

export type Strength = {
  stars: number;
  directions: Direction[];
  /** Самое крупное направление. */
  top: Direction;
  /** Что сделать для следующей звезды; null — уже максимум. */
  hint: string | null;
  /** Описание для карточки на Обзоре. */
  summary: string;
};

export const BONDS_DIRECTION = "Облигации";
const NO_SECTOR = "Без отрасли";

export function directionOf(h: Pick<StrengthHolding, "type" | "sector">) {
  if (h.type === "BOND") return BONDS_DIRECTION;
  if (h.type === "STOCK") return h.sector ?? NO_SECTOR;
  return CLASS_LABELS[h.type];
}

/** Направления по убыванию доли. */
export function portfolioDirections(holdings: StrengthHolding[]): Direction[] {
  const groups = new Map<string, number>();
  for (const h of holdings) if (h.value > 0) groups.set(directionOf(h), (groups.get(directionOf(h)) ?? 0) + h.value);
  const total = [...groups.values()].reduce((s, v) => s + v, 0);
  if (total <= 0) return [];
  return [...groups]
    .map(([label, value]) => ({ label, value, share: value / total }))
    .sort((a, b) => b.value - a.value);
}

/** Число звёзд по числу направлений и доле самого крупного. */
export function strengthStars(directionCount: number, topShare: number): number {
  if (directionCount <= 0) return 0;
  if (directionCount >= cfg.fifthStarMinDirections && topShare <= cfg.fifthStarMaxShare + 1e-9) return cfg.maxStars;
  let stars = Math.min(directionCount, cfg.maxStarsByDirections);
  if (topShare > cfg.concentratedShare) stars = Math.min(stars, cfg.concentratedMaxStars);
  return Math.max(stars, 1);
}

const COUNT_WORDS = ["одному", "двум", "трём", "четырём", "пяти", "шести", "семи", "восьми", "девяти", "десяти"];
function directionsText(n: number) {
  const word = COUNT_WORDS[n - 1];
  return word ? `${word} ${n === 1 ? "направлению" : "направлениям"}` : `${n} направлениям`;
}

export function portfolioStrengthOf(holdings: StrengthHolding[]): Strength | null {
  const directions = portfolioDirections(holdings);
  if (directions.length === 0) return null;
  const top = directions[0];
  const n = directions.length;
  const stars = strengthStars(n, top.share);
  const where = top.label === BONDS_DIRECTION ? "облигации" : `«${top.label}»`;
  const spread = n === 1 ? "Все деньги в одном направлении." : `Деньги разложены по ${directionsText(n)}.`;

  let hint: string | null;
  let summary: string;
  if (stars === cfg.maxStars) {
    hint = null;
    summary = `${spread} Ни в одном нет больше трети портфеля — так одной отрасли труднее сильно навредить.`;
  } else if (n === 1) {
    hint = "Всё в одном направлении: добавь бумаги из других секторов или облигации";
    summary = `${spread} Добавь бумаги из других секторов или облигации — так портфель станет прочнее.`;
  } else if (top.share > cfg.concentratedShare) {
    hint = `Больше половины портфеля — ${where}: добавь бумаги из других направлений`;
    summary = `${spread} Чтобы получить больше звёзд, уменьши долю самого крупного направления: сейчас в нём больше половины портфеля.`;
  } else if (n < cfg.fifthStarMinDirections) {
    hint = "Добавь бумаги из другого сектора или облигации";
    summary = `${spread} Чтобы получить ещё звезду, добавь бумаги из другого сектора или облигации.`;
  } else {
    hint = `Больше трети портфеля — ${where}: добавь бумаги из других направлений`;
    summary = `${spread} Чтобы получить пятую звезду, уменьши долю самого крупного сектора: сейчас в нём больше трети портфеля.`;
  }
  return { stars, directions, top, hint, summary };
}
