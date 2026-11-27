// Квест-история (1.8 «Все покупают»): счёт игрока по сценам, итог, «А если бы…». Логика перенесена из прототипа
// методиста как есть. Чистые функции без зависимостей — работают и на экране, и в тестах.

import type { StoryAction, StoryQuest } from "@/lib/learning/content";

export type Account = { sh: number; cash: number; debt: number; extra: number; cost: number; noCash: boolean };

/** Применить действие варианта к счёту при цене p. */
export function applyAction(s0: Account, a: StoryAction, p: number): Account {
  const s = { sh: s0.sh, cash: s0.cash, debt: s0.debt, extra: s0.extra, cost: s0.cost, noCash: false };
  const buy = (money: number) => {
    const n = Math.floor(Math.min(money, s.cash) / p);
    if (n <= 0) {
      s.noCash = true;
      return;
    }
    s.sh += n;
    s.cash -= n * p;
    s.cost += n * p;
  };
  if (a.t === "all") buy(s.cash);
  if (a.t === "amt") buy(a.v);
  if (a.t === "borrowAll") {
    s.debt += a.v;
    s.cash += a.v;
    buy(s.cash);
  }
  if (a.t === "borrow") {
    s.debt += a.v;
    s.cash += a.v;
    buy(a.v);
  }
  if (a.t === "fee") {
    s.extra += a.v;
    buy(s.cash);
  }
  if (a.t === "target") {
    const cur = s.sh * p;
    if (cur < a.v) buy(a.v - cur);
    else {
      const k = Math.round((cur - a.v) / p);
      if (k > 0) {
        s.cost -= (s.cost * k) / s.sh;
        s.sh -= k;
        s.cash += k * p;
      }
    }
  }
  return s;
}

/** Цена в день сцены (номер с 1); 0 — цена до первой сцены. */
export const scenePrice = (q: StoryQuest, n: number) => q.prices[n];

/** Счёт перед каждой сценой: states[i] — перед сценой i+1, states[n] — после последней. picks[i] = −1 — ещё не выбрано. */
export function accountStates(q: StoryQuest, picks: number[]): Account[] {
  const S: Account[] = [{ sh: 0, cash: q.startCash, debt: 0, extra: 0, cost: 0, noCash: false }];
  q.scenes.forEach((sc, i) => {
    const pk = picks[i] ?? -1;
    S.push(pk >= 0 ? applyAction(S[i], sc.options[pk].action, scenePrice(q, i + 1)) : S[i]);
  });
  return S;
}

/** Стоимость счёта при цене p: бумаги + свободные − долг − заплаченное «аналитику». */
export const valueAt = (s: Pick<Account, "sh" | "cash" | "debt" | "extra">, p: number) => s.sh * p + s.cash - s.debt - s.extra;

/** «Хладнокровие»: сколько раз выбрано лучшее решение. */
export function coldCount(q: StoryQuest, picks: number[]) {
  return picks.reduce((n, p, i) => n + (p >= 0 && q.scenes[i]?.options[p]?.verdict === "best" ? 1 : 0), 0);
}

export function storyTier(q: StoryQuest, cold: number) {
  return q.tiers.find((t) => cold <= t.max) ?? q.tiers.at(-1)!;
}

/** Итоги: счёт на последний день, самый страшный день, «А если бы…» по трём ценам. */
export function storySummary(q: StoryQuest, picks: number[]) {
  const S = accountStates(q, picks);
  const fin = S[q.scenes.length];
  const finalPrice = q.prices.at(-1)!;
  const worstPrice = scenePrice(q, q.worstScene);
  const finalValue = valueAt(fin, finalPrice);
  const worst = valueAt(S[q.worstScene - 1], worstPrice) - q.startCash;
  const whatIf = q.whatIf.rows.map((r) => ({
    name: r.name,
    you: Boolean(r.you),
    values: q.whatIf.prices.map((p) => (r.you ? valueAt(fin, p) : valueAt({ sh: r.shares, cash: r.cash, debt: r.debt, extra: 0 }, p)) - q.startCash),
  }));
  return { states: S, fin, finalPrice, finalValue, delta: finalValue - q.startCash, worst, worstPrice, whatIf, cold: coldCount(q, picks) };
}
