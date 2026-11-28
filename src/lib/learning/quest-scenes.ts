// «Квест-сцены» — общий движок квестов 1.8 «Все покупают», 2.7 «Инвест-клуб», 2.10 «Ставка выросла»:
// учебный портфель из одной или нескольких бумаг, действия вариантов, счёт по сценам, итог, «А если бы…».
// Логика квеста 1.8 перенесена из прототипа методиста как есть (одна бумага — тот же счёт).
// Чистые функции без зависимостей — работают и на экране, и в тестах.

import type { SceneAction, ScenesQuest } from "@/lib/learning/content";

export type Account = {
  /** Штук каждой бумаги и сколько за них заплачено (по номерам assets). */
  sh: number[];
  cost: number[];
  cash: number;
  /** Отложено на покупку акций (budget → split). */
  budget: number;
  deposit: number;
  debt: number;
  extra: number;
  /** Купить было не на что. */
  noCash: boolean;
};

type Prices = number[];

/** Цены всех бумаг в день сцены (номер с 1); 0 — до первой сцены. */
export const scenePrices = (q: ScenesQuest, n: number): Prices => q.assets.map((a) => a.prices[n]);

/** Старт: свободные деньги и бумаги по ценам до первой сцены. */
export function startAccount(q: ScenesQuest): Account {
  const p0 = scenePrices(q, 0);
  const sh = q.assets.map((_, i) => q.start.shares?.[i] ?? 0);
  return { sh, cost: sh.map((n, i) => n * p0[i]), cash: q.start.cash, budget: 0, deposit: 0, debt: 0, extra: 0, noCash: false };
}

const clone = (s: Account): Account => ({ ...s, sh: [...s.sh], cost: [...s.cost], noCash: false });

/** Купить на money (не больше свободных) поровну между бумагами list; целыми штуками. */
function buyEqual(s: Account, money: number, list: number[], p: Prices) {
  const budget = Math.min(money, s.cash);
  let bought = 0;
  for (const i of list) {
    const n = Math.floor(Math.min(budget / list.length, s.cash) / p[i]);
    if (n <= 0) continue;
    s.sh[i] += n;
    s.cash -= n * p[i];
    s.cost[i] += n * p[i];
    bought += n;
  }
  if (bought === 0) s.noCash = true;
}

/** Продать k штук бумаги i: себестоимость уменьшается пропорционально. Возвращает выручку. */
function sellSome(s: Account, i: number, k: number, p: Prices) {
  const n = Math.min(k, s.sh[i]);
  if (n <= 0) return 0;
  s.cost[i] -= (s.cost[i] * n) / s.sh[i];
  s.sh[i] -= n;
  return n * p[i];
}

function targetsOf(s: Account, assets: number[] | "held" | undefined) {
  if (assets === "held") return s.sh.flatMap((n, i) => (n > 0 ? [i] : []));
  return assets ?? [0];
}

/** Применить действие варианта к счёту при ценах p. */
export function applyAction(s0: Account, a: SceneAction, p: Prices): Account {
  const s = clone(s0);
  switch (a.t) {
    case "none":
      break;
    case "all": {
      if (a.from === "any") {
        s.cash += s.deposit;
        s.deposit = 0;
      }
      const list = targetsOf(s, a.assets);
      if (list.length === 0) s.noCash = true;
      else buyEqual(s, s.cash, list, p);
      break;
    }
    case "amt":
      buyEqual(s, a.v, targetsOf(s, a.assets), p);
      break;
    case "borrowAll":
      s.debt += a.v;
      s.cash += a.v;
      buyEqual(s, s.cash, targetsOf(s, a.assets), p);
      break;
    case "borrow":
      s.debt += a.v;
      s.cash += a.v;
      buyEqual(s, a.v, targetsOf(s, a.assets), p);
      break;
    case "fee":
      s.extra += a.v;
      buyEqual(s, s.cash, targetsOf(s, a.assets), p);
      break;
    case "target": {
      const i = a.asset ?? 0;
      const cur = s.sh[i] * p[i];
      if (cur < a.v) buyEqual(s, a.v - cur, [i], p);
      else {
        const k = Math.round((cur - a.v) / p[i]);
        if (k > 0) s.cash += sellSome(s, i, k, p);
      }
      break;
    }
    case "budget": {
      const v = Math.min(a.v, s.cash);
      s.cash -= v;
      s.budget += v;
      break;
    }
    case "split": {
      const total = a.w.reduce((x, y) => x + y, 0);
      const money = s.budget;
      s.cash += s.budget;
      s.budget = 0;
      let bought = 0;
      a.w.forEach((w, i) => {
        if (!total || !w) return;
        const n = Math.floor(Math.min((money * w) / total, s.cash) / p[i]);
        if (n <= 0) return;
        s.sh[i] += n;
        s.cash -= n * p[i];
        s.cost[i] += n * p[i];
        bought += n;
      });
      if (bought === 0) s.noCash = true;
      break;
    }
    case "sell":
      for (const i of a.assets ?? s.sh.map((_, k) => k)) s.cash += sellSome(s, i, s.sh[i], p);
      break;
    case "deposit": {
      if (a.v === undefined) {
        s.sh.forEach((n, i) => (s.cash += sellSome(s, i, n, p)));
        s.cash += s.budget;
        s.budget = 0;
        s.deposit += s.cash;
        s.cash = 0;
        break;
      }
      if (a.sell && a.sell.every((k, i) => s.sh[i] >= k)) {
        // Как в документе: продать указанные штуки, вся выручка — на вклад
        a.sell.forEach((k, i) => (s.deposit += sellSome(s, i, k, p)));
        break;
      }
      const fromCash = Math.min(a.v, s.cash);
      s.cash -= fromCash;
      s.deposit += fromCash;
      const rest = a.v - fromCash;
      const held = s.sh.reduce((x, n, i) => x + n * p[i], 0);
      if (rest > 0 && held > 0) {
        const f = Math.min(1, rest / held);
        s.sh.forEach((n, i) => (s.deposit += sellSome(s, i, Math.ceil(n * f), p)));
      }
      break;
    }
  }
  return s;
}

/** Счёт перед каждой сценой: states[i] — перед сценой i+1, states[n] — после последней. picks[i] = −1 — ещё не выбрано. */
export function accountStates(q: ScenesQuest, picks: number[]): Account[] {
  const S: Account[] = [startAccount(q)];
  q.scenes.forEach((sc, i) => {
    const pk = picks[i] ?? -1;
    S.push(pk >= 0 ? applyAction(S[i], sc.options[pk].action, scenePrices(q, i + 1)) : S[i]);
  });
  return S;
}

/** Стоимость счёта при ценах p: бумаги + свободные + отложенные + вклад (без процентов) − долг − заплаченное. */
export function valueAt(s: Pick<Account, "sh" | "cash" | "debt" | "extra"> & Partial<Pick<Account, "budget" | "deposit">>, p: Prices) {
  return s.sh.reduce((x, n, i) => x + n * p[i], 0) + s.cash + (s.budget ?? 0) + (s.deposit ?? 0) - s.debt - s.extra;
}

/** Проценты по вкладу к концу срока (простые). */
export function depositInterest(q: ScenesQuest, amount: number) {
  return q.deposit ? Math.round((amount * q.deposit.rate * q.deposit.months) / 12) : 0;
}

/** Стартовая стоимость портфеля — от неё считаются итог и «А если бы…». */
export const startValue = (q: ScenesQuest) => valueAt(startAccount(q), scenePrices(q, 0));

/** Сколько раз выбрано лучшее решение. */
export function bestCount(q: ScenesQuest, picks: number[]) {
  return picks.reduce((n, p, i) => n + (p >= 0 && q.scenes[i]?.options[p]?.verdict === "best" ? 1 : 0), 0);
}

export function sceneTier(q: ScenesQuest, best: number) {
  return q.tiers.find((t) => best <= t.max) ?? q.tiers.at(-1)!;
}

/** Деньги с датой: хватает ли их и почему. */
export function goalStatus(q: ScenesQuest, fin: Account, finalValue: number) {
  if (!q.goal) return null;
  const { amount } = q.goal;
  const back = fin.deposit + depositInterest(q, fin.deposit);
  const safe = fin.cash + fin.budget + back - fin.debt;
  if (safe >= amount) {
    if (fin.deposit > 0) return { ok: true, text: `Да: вклад вернёт ${back.toLocaleString("ru-RU")} ₽` };
    return { ok: true, text: "Да: деньги лежат отдельно от акций" };
  }
  if (finalValue >= amount) return { ok: false, text: `Зависит от цены: по ценам дня ${q.finalDay} хватило бы, гарантий нет` };
  return { ok: false, text: `Нет: не хватает ${Math.round(amount - finalValue).toLocaleString("ru-RU")} ₽` };
}

const asPrices = (p: number | number[]) => (Array.isArray(p) ? p : [p]);
const asShares = (s: number | number[], n: number) => (Array.isArray(s) ? s : [s, ...Array(n - 1).fill(0)]);

/** Итоги: счёт на последний день, самый страшный день, деньги с датой, «А если бы…» по трём наборам цен. */
export function scenesSummary(q: ScenesQuest, picks: number[]) {
  const S = accountStates(q, picks);
  const n = q.scenes.length;
  const fin = S[n];
  const finalPrices = scenePrices(q, n);
  const base = startValue(q);
  const finalValue = valueAt(fin, finalPrices);
  const worst = valueAt(S[q.worstScene - 1], scenePrices(q, q.worstScene)) - base;
  const whatIf = q.whatIf.rows.map((r) => ({
    name: r.name,
    you: Boolean(r.you),
    values: q.whatIf.prices.map((p) => {
      const P = asPrices(p);
      if (r.you) return valueAt(fin, P) - base;
      return valueAt({ sh: asShares(r.shares, q.assets.length), cash: r.cash, deposit: r.deposit, debt: r.debt, extra: 0 }, P) - base;
    }),
  }));
  return {
    states: S,
    fin,
    finalPrices,
    finalValue,
    delta: finalValue - base,
    worst,
    whatIf,
    best: bestCount(q, picks),
    goal: goalStatus(q, fin, finalValue),
    interest: depositInterest(q, fin.deposit),
  };
}
