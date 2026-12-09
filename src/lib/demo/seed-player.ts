// Демо-игрок «середина пути» (deploy/DEPLOY.md, «Демо-стенд»). Только DEMO_MODE=1 и база *_demo (guard.ts).
// Без `server-only`: принимает Db, вызывается route handler'ом app-demo и интеграционным тестом.
//
// Всё — теми же путями, что у настоящего игрока, но задним числом (за последние demo.historyDays дней):
//  - старт: initPlayerState (профиль, кошелёк, стрик, портфель и стартовый капитал через журнал);
//  - обучение: прогресс шагов, попытки тестов с ответами, награды — grantRewards с теми же ключами
//    (lesson_read:, lesson_test:, block_test:, quest:, exam:, exam_rubliks:, exam_coins:), стрик — applyActivity;
//  - сделки: заявка MARKET (FILLED) + applyFill по закрытию дневной свечи из нашей базы (журнал TRADE и COMMISSION),
//    НКД облигации — по расписанию купонов (accruedAt);
//  - снимки: createDailySnapshots за каждый день истории — графики и Аналитика заполнены;
//  - достижения: те же правила (evaluate), что у checkAchievements, монеты по редкости. XP за достижения демо
//    не начисляет: иначе «середина пути» (уровень 4–5) превратится в 7-й уровень (achievements.xp временно крупные);
//  - гардероб: buyItem; заявка: placeOrder (настоящая лимитная заявка с резервом).
// Даты в журнале выставляются задним числом: снимки и Аналитика считают состояние по событиям до конца дня.

import { randomInt, randomUUID } from "node:crypto";
import { auth as authConfig, coins as coinsCfg, demo, housingStageForLevel, learning, market } from "@/config/economy";
import { LEGAL_DOC_IDS } from "@/content/legal";
import { lookOptions, lookSchema, type LookPart } from "@/content/character";
import { Prisma } from "@/generated/prisma/client";
import type { InstrumentType } from "@/generated/prisma/enums";
import { evaluate, RULES } from "@/lib/achievements/rules";
import { loadFacts } from "@/lib/achievements/service";
import { grantCharacterCoins } from "@/lib/coins";
import type { Db } from "@/lib/db-client";
import { assertDemoMode } from "@/lib/demo/guard";
import { grantRewards, type Reward } from "@/lib/learning/rewards";
import { lessonTestXp, questXp, testPassed } from "@/lib/learning/scoring";
import { applyActivity, type StreakState } from "@/lib/learning/streak";
import { addDays, dayKeyToDbDate, mskDayKey, mskDayStart } from "@/lib/market/time";
import { initPlayerState } from "@/lib/player-init";
import { accruedAt } from "@/lib/portfolio/state";
import { createDailySnapshots } from "@/lib/portfolio/snapshot";
import { pickUniquePublicId } from "@/lib/public-id";
import { applyFill, TradeError } from "@/lib/trading/execute";
import { placeOrder } from "@/lib/trading/orders";
import { buyItem } from "@/lib/wardrobe/service";

/** Почта демо-игроков: по ней их находит очистка (cleanup.ts). Домен .invalid письма не примет. */
export const DEMO_EMAIL_DOMAIN = "demo.invalid";
export const DEMO_NICK_PREFIX = "Гость_";

const D = (v: string | number | Prisma.Decimal) => new Prisma.Decimal(v.toString());
const HOUR = 60 * 60 * 1000;

// ── План обучения: блок 1 пройден с разными результатами, блок 2 начат ──
// day — дней назад (МСК), wrong — ошибок в попытке; у квеста — лучшие решения во всех раундах, кроме одного.
type StepPlan = { slug: string; day: number; wrong?: number; retake?: { day: number; wrong: number } };
const LEARNING_PLAN: StepPlan[] = [
  { slug: "money-and-inflation", day: 27, wrong: 0 },
  { slug: "why-invest", day: 25, wrong: 1 },
  { slug: "first-10000", day: 24 },
  { slug: "risk-and-return", day: 22, wrong: 2, retake: { day: 20, wrong: 0 } }, // не сдал, пересдал без ошибок
  { slug: "money-test", day: 19, wrong: 1 },
  { slug: "where-to-buy", day: 17, wrong: 1 },
  { slug: "investor-psychology", day: 15, wrong: 0 },
  { slug: "everyone-buys", day: 14 },
  { slug: "strategy-and-rebalancing", day: 12, wrong: 1 },
  { slug: "what-are-stocks", day: 4, wrong: 1 },
  { slug: "stock-types", day: 3, wrong: 0 },
  { slug: "stock-risk-and-return", day: 1, wrong: 2 }, // не сдан: текущий шаг — пересдача
];
/** Финальный тест блока 1 (кроме первого шага блока 2, всё до него пройдено). */
const EXAM_PLAN = { block: "money", day: 10, wrong: 2 };
/** Дни учёбы без шагов — чтобы серия на Главной была (4 дня подряд до вчера), а «Неделя в деле» — нет. */
const EXTRA_ACTIVITY_DAYS = [2];

// ── План сделок: акции разных отраслей и одна ОФЗ; веса — доли demo.buyBudget ──
/** Порядок выбора акций: первыми — бумаги из разных отраслей. */
const STOCK_PREFERENCE = ["SBER", "LKOH", "YDEX", "X5", "GMKN", "MOEX", "T", "TATN", "OZON", "GAZP"];
type TradePlan = { day: number } & ({ stock: number; weight: number } | { bond: true; weight: number } | { sellStock: number; share: number });
const TRADE_PLAN: TradePlan[] = [
  { stock: 0, day: 27, weight: 1.25 },
  { stock: 1, day: 24, weight: 1.2 },
  { stock: 2, day: 21, weight: 1 },
  { bond: true, day: 18, weight: 1 },
  { stock: 3, day: 13, weight: 1 },
  { stock: 4, day: 9, weight: 0.8 },
  { sellStock: 0, day: 6, share: 0.5 },
  { stock: 5, day: 5, weight: 0.7 },
];

/** Когда получены достижения (дней назад) — для карточки «получено …». */
const ACHIEVEMENT_DAYS: Record<string, number> = {
  first_step: 27,
  excellent: 27,
  first_trade: 27,
  mistakes_fixed: 20,
  first_bond: 18,
  state_creditor: 18,
  not_one_basket: 13,
  graduate: 10,
};
/** На витрину — первое из полученных. */
const SHOWCASE_PREFERENCE = ["graduate", "not_one_basket", "excellent", "first_trade"];

function randomLook() {
  const look = Object.fromEntries(
    (Object.keys(lookOptions) as LookPart[]).map((part) => [part, lookOptions[part][randomInt(lookOptions[part].length)].id]),
  );
  return lookSchema.parse(look);
}

/** Момент дня `daysAgo` назад по Москве, в часах от полуночи МСК. */
function atDay(today: string, daysAgo: number, hour: number) {
  return new Date(mskDayStart(addDays(today, -daysAgo)).getTime() + hour * HOUR + randomInt(0, 50) * 60_000);
}

type Ctx = { db: Db; userId: string; portfolioId: string; today: string; activity: Set<string> };

/** Награды — тем же grantRewards, затем дата записи журнала задним числом. */
async function grant(ctx: Ctx, rewards: Reward[], at: Date) {
  if (!rewards.length) return;
  await ctx.db.$transaction(async (tx) => {
    await grantRewards(tx, ctx.userId, rewards);
    await tx.ledgerEntry.updateMany({
      where: { userId: ctx.userId, idempotencyKey: { in: rewards.map((r) => r.key) } },
      data: { createdAt: at },
    });
  });
}

type QuestionRow = { id: string; options: { id: string; isCorrect: boolean }[] };

/** Завершённая попытка с ответами: первые `wrong` вопросов — неверный вариант, остальные — верный. */
async function attempt(
  ctx: Ctx,
  a: { kind: "TEST" | "EXAM"; lessonId?: string; blockId?: string; questions: QuestionRow[]; wrong: number; at: Date; first: boolean; xp: number },
) {
  const wrongIds = new Set(a.questions.slice(0, a.wrong).map((q) => q.id));
  const answers = a.questions.map((q) => {
    const bad = wrongIds.has(q.id);
    const option = q.options.find((o) => o.isCorrect !== bad) ?? q.options[0];
    return { questionId: q.id, optionId: option.id, correct: option.isCorrect };
  });
  const correct = answers.filter((x) => x.correct).length;
  await ctx.db.testAttempt.create({
    data: {
      userId: ctx.userId,
      kind: a.kind,
      lessonId: a.lessonId ?? null,
      blockId: a.blockId ?? null,
      correct,
      total: a.questions.length,
      isFirstAttempt: a.first,
      answers,
      xpAwarded: a.xp,
      createdAt: new Date(a.at.getTime() - 6 * 60_000),
      finishedAt: a.at,
    },
  });
  return { correct, total: a.questions.length, passed: testPassed(correct, a.questions.length) };
}

const QUESTION_SELECT = { id: true, options: { orderBy: { order: "asc" as const }, select: { id: true, isCorrect: true } } };

async function seedLearning(ctx: Ctx) {
  const { db, userId, today } = ctx;
  const steps = await db.lesson.findMany({
    where: { slug: { in: LEARNING_PLAN.map((p) => p.slug) }, isActive: true, comingSoon: false },
    select: {
      id: true,
      slug: true,
      kind: true,
      meta: true,
      questions: { where: { kind: "LESSON_TEST" }, orderBy: { order: "asc" }, select: QUESTION_SELECT },
    },
  });
  const bySlug = new Map(steps.map((s) => [s.slug, s]));

  for (const plan of LEARNING_PLAN) {
    const step = bySlug.get(plan.slug);
    if (!step) continue; // шаг убрали из курса — пропускаем
    const at = atDay(today, plan.day, 16);
    ctx.activity.add(mskDayKey(at));

    if (step.kind === "QUEST") {
      const quest = (step.meta as { quest?: { type: string; rounds?: unknown[]; scenes?: unknown[] } } | null)?.quest;
      const total = (quest?.type === "choice" ? quest.rounds?.length : quest?.scenes?.length) ?? 0;
      const best = Math.max(0, total - 1);
      await db.lessonProgress.create({ data: { userId, lessonId: step.id, attempts: 1, bestScore: best, passedAt: at } });
      await grant(ctx, [{ currency: "XP", amount: questXp(step.slug, best), source: "CHALLENGE", key: `quest:${step.id}`, refType: "lesson", refId: step.id }], at);
      continue;
    }

    const rewards: Reward[] = [];
    if (step.kind === "LESSON") {
      rewards.push({ currency: "XP", amount: learning.lessonRead.xp, source: "LESSON", key: `lesson_read:${step.id}`, refType: "lesson", refId: step.id });
    }
    let progress = { attempts: 0, bestScore: 0, passedAt: null as Date | null };
    if (step.questions.length && plan.wrong !== undefined) {
      const tries = [{ wrong: plan.wrong, at: new Date(at.getTime() + 20 * 60_000) }];
      if (plan.retake) tries.push({ wrong: plan.retake.wrong, at: atDay(today, plan.retake.day, 17) });
      for (const [i, t] of tries.entries()) {
        const first = i === 0;
        const preview = Math.max(0, step.questions.length - Math.min(t.wrong, step.questions.length));
        const xp =
          step.kind === "TEST"
            ? testPassed(preview, step.questions.length) && !progress.passedAt
              ? learning.blockTest.xp
              : 0
            : lessonTestXp(preview, first);
        const r = await attempt(ctx, { kind: "TEST", lessonId: step.id, questions: step.questions, wrong: t.wrong, at: t.at, first, xp });
        ctx.activity.add(mskDayKey(t.at));
        progress = {
          attempts: progress.attempts + 1,
          bestScore: Math.max(progress.bestScore, r.correct),
          passedAt: progress.passedAt ?? (r.passed ? t.at : null),
        };
        if (xp > 0) {
          const key = step.kind === "TEST" ? `block_test:${step.id}` : `lesson_test:${step.id}`;
          await grant(ctx, [{ currency: "XP", amount: xp, source: "TEST", key, refType: "lesson", refId: step.id }], t.at);
        }
      }
    }
    await db.lessonProgress.create({
      data: { userId, lessonId: step.id, readAt: step.kind === "LESSON" ? at : null, ...progress },
    });
    await grant(ctx, rewards, at);
  }

  // Финальный тест блока 1
  const block = await db.learningBlock.findUnique({
    where: { slug: EXAM_PLAN.block },
    select: { id: true, questions: { where: { kind: "EXAM" }, orderBy: { order: "asc" }, select: QUESTION_SELECT } },
  });
  if (block?.questions.length) {
    const at = atDay(today, EXAM_PLAN.day, 18);
    ctx.activity.add(mskDayKey(at));
    const r = await attempt(ctx, { kind: "EXAM", blockId: block.id, questions: block.questions, wrong: EXAM_PLAN.wrong, at, first: true, xp: learning.exam.xp });
    if (r.passed) {
      const ref = { refType: "block", refId: block.id };
      await grant(
        ctx,
        [
          { currency: "XP", amount: learning.exam.xp, source: "EXAM", key: `exam:${block.id}`, ...ref },
          { currency: "RUBLIK", amount: learning.exam.rubliks, source: "EXAM", key: `exam_rubliks:${block.id}`, ...ref },
          { currency: "COIN", amount: coinsCfg.examFirstPass, source: "EXAM", key: `exam_coins:${block.id}`, ...ref },
        ],
        at,
      );
    }
  }
}

async function seedStreak(ctx: Ctx) {
  for (const d of EXTRA_ACTIVITY_DAYS) ctx.activity.add(addDays(ctx.today, -d));
  const days = [...ctx.activity].sort();
  let s: StreakState = { current: 0, best: 0, lastActiveDay: null, freezes: 0 };
  for (const day of days) s = applyActivity(s, day);
  await ctx.db.activityDay.createMany({ data: days.map((day) => ({ userId: ctx.userId, day: dayKeyToDbDate(day) })), skipDuplicates: true });
  await ctx.db.streak.update({
    where: { userId: ctx.userId },
    data: { current: s.current, best: s.best, freezes: s.freezes, lastActiveDay: s.lastActiveDay ? dayKeyToDbDate(s.lastActiveDay) : null },
  });
}

type InstrumentRow = { id: string; secid: string; lotSize: number; type: InstrumentType; sector: string | null; accruedInterest: Prisma.Decimal | null };

/** Акции для портфеля: по одной из разных отраслей, потом — остальные; только с дневными свечами в базе. */
async function pickInstruments(db: Db, since: Date) {
  const withBars = { isActive: true, bars: { some: { interval: "D1" as const, ts: { lt: since } } } } satisfies Prisma.InstrumentWhereInput;
  const select = { id: true, secid: true, lotSize: true, type: true, sector: true, accruedInterest: true, maturityDate: true };
  const stocks = await db.instrument.findMany({ where: { type: "STOCK", ...withBars }, select });
  const order = (s: { secid: string }) => {
    const i = STOCK_PREFERENCE.indexOf(s.secid);
    return i < 0 ? STOCK_PREFERENCE.length : i;
  };
  stocks.sort((a, b) => order(a) - order(b));
  const picked: typeof stocks = [];
  const sectors = new Set<string | null>();
  for (const s of stocks) {
    if (picked.length < demo.stocks && !sectors.has(s.sector)) {
      picked.push(s);
      sectors.add(s.sector);
    }
  }
  for (const s of stocks) if (picked.length < demo.stocks && !picked.includes(s)) picked.push(s);

  const yearAhead = new Date(Date.now() + 365 * 24 * HOUR);
  const bond = await db.instrument.findFirst({
    where: { type: "BOND", isOfz: true, ...withBars, OR: [{ maturityDate: null }, { maturityDate: { gt: yearAhead } }] },
    orderBy: { secid: "asc" },
    select,
  });
  return { stocks: picked as InstrumentRow[], bond: bond as InstrumentRow | null, rest: stocks.filter((s) => !picked.includes(s)) as InstrumentRow[] };
}

/** Последняя дневная свеча не позже дня `at` и не раньше недели до него. */
async function barOn(db: Db, instrumentId: string, at: Date) {
  const dayEnd = mskDayStart(addDays(mskDayKey(at), 1));
  return db.priceBar.findFirst({
    where: { instrumentId, interval: "D1", ts: { lt: dayEnd, gte: new Date(dayEnd.getTime() - 8 * 24 * HOUR) } },
    orderBy: { ts: "desc" },
    select: { ts: true, close: true },
  });
}

async function trade(ctx: Ctx, instrument: InstrumentRow, side: "BUY" | "SELL", daysAgo: number, size: { budget?: number; share?: number }) {
  const { db, userId, portfolioId, today } = ctx;
  const bar = await barOn(db, instrument.id, atDay(today, daysAgo, 12));
  if (!bar || bar.close.lte(0)) return;
  // Торговый день свечи (выходных свечей нет), ближе к закрытию основной сессии; цена — закрытие дня
  const day = mskDayKey(bar.ts);
  if (day >= today) return;
  const at = new Date(mskDayStart(day).getTime() + 17 * HOUR + randomInt(0, 50) * 60_000);
  const price = bar.close;
  const accrued = instrument.type === "BOND" ? ((await accruedAt(db, [instrument], at)).get(instrument.id) ?? null) : null;

  let lots: number;
  if (side === "BUY") {
    const perLot = price.plus(accrued ?? 0).mul(instrument.lotSize).mul(1 + market.commissionRate);
    lots = Math.max(1, Math.floor(D(size.budget ?? 0).div(perLot).toNumber()));
  } else {
    const pos = await db.position.findUnique({ where: { portfolioId_instrumentId: { portfolioId, instrumentId: instrument.id } }, select: { quantity: true } });
    lots = Math.floor(((pos?.quantity ?? 0) / instrument.lotSize) * (size.share ?? 0));
    if (lots < 1) return;
  }

  await db.$transaction(async (tx) => {
    const [portfolio] = await tx.$queryRaw<{ id: string; cash: Prisma.Decimal }[]>`
      SELECT id, cash FROM portfolios WHERE id = ${portfolioId} FOR UPDATE`;
    const order = await tx.order.create({
      data: { portfolioId, instrumentId: instrument.id, side, type: "MARKET", lots, status: "FILLED", createdAt: at, closedAt: at },
      select: { id: true },
    });
    await applyFill(tx, { userId, portfolio, instrument: { ...instrument, accruedInterest: accrued }, side, lots, price, orderId: order.id, now: at });
    // «Терпеливый» и события профиля считают от покупки, а не от момента создания демо
    if (side === "BUY") {
      await tx.position.updateMany({ where: { portfolioId, instrumentId: instrument.id, openedAt: { gt: at } }, data: { openedAt: at } });
    }
  }).catch((error) => {
    // Не хватило рубликов на этот лот — просто без этой сделки
    if (!(error instanceof TradeError && error.code === "INSUFFICIENT_FUNDS")) throw error;
  });
}

async function seedPortfolio(ctx: Ctx) {
  const since = mskDayStart(ctx.today);
  const { stocks, bond, rest } = await pickInstruments(ctx.db, since);
  for (const p of TRADE_PLAN) {
    if ("bond" in p) {
      if (bond) await trade(ctx, bond, "BUY", p.day, { budget: demo.buyBudget * p.weight });
    } else if ("sellStock" in p) {
      if (stocks[p.sellStock]) await trade(ctx, stocks[p.sellStock], "SELL", p.day, { share: p.share });
    } else if (stocks[p.stock]) {
      await trade(ctx, stocks[p.stock], "BUY", p.day, { budget: demo.buyBudget * p.weight });
    }
  }
  return { stocks, bond, rest };
}

/** Ежедневные снимки за всю историю — только этого портфеля. */
async function seedSnapshots(ctx: Ctx) {
  for (let i = demo.historyDays; i >= 1; i--) {
    await createDailySnapshots(ctx.db, addDays(ctx.today, -i), { portfolioIds: [ctx.portfolioId] });
  }
}

/** Достижения по тем же правилам, что у checkAchievements: полученные — с монетами, остальные — с прогрессом. */
async function seedAchievements(ctx: Ctx) {
  const { db, userId, today } = ctx;
  const catalog = await db.achievement.findMany({ where: { enabled: true }, select: { id: true, code: true, rarity: true } });
  const known = catalog.filter((a) => RULES[a.code]);
  const results = evaluate(await loadFacts(db, userId), known.map((a) => a.code));
  const unlocked = known.filter((a) => results.get(a.code)?.done);
  const showcase = SHOWCASE_PREFERENCE.find((c) => unlocked.some((a) => a.code === c)) ?? unlocked[0]?.code;

  await db.userAchievement.createMany({
    data: known
      .filter((a) => results.get(a.code)!.done || results.get(a.code)!.progress > 0)
      .map((a) => {
        const done = results.get(a.code)!.done;
        return {
          userId,
          achievementId: a.id,
          progress: results.get(a.code)!.progress,
          unlockedAt: done ? atDay(today, ACHIEVEMENT_DAYS[a.code] ?? 1, 19) : null,
          showcaseSlot: done && a.code === showcase ? 1 : null,
        };
      }),
  });
  for (const a of unlocked) {
    await grant(
      ctx,
      [{ currency: "COIN", amount: coinsCfg.achievement[a.rarity], source: "ACHIEVEMENT", key: `achievement:${a.code}`, refType: "achievement", refId: a.code }],
      atDay(today, ACHIEVEMENT_DAYS[a.code] ?? 1, 19),
    );
  }
  return unlocked.length;
}

/** Свободный ник «Гость_NNNN» (ник уникален без учёта регистра — ловит индекс nicknameKey). */
async function setNickname(db: Db, userId: string, data: Prisma.ProfileUpdateInput) {
  for (let i = 0; i < 30; i++) {
    const nickname = `${DEMO_NICK_PREFIX}${randomInt(i < 20 ? 1000 : 10000, i < 20 ? 10000 : 100000)}`;
    const key = nickname.toLowerCase();
    try {
      await db.profile.update({ where: { userId }, data: { ...data, nickname, nicknameLower: key, nicknameKey: key } });
      return nickname;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
    }
  }
  throw new Error("Не удалось подобрать свободный ник демо-игрока");
}

export type DemoPlayer = { userId: string; nickname: string; level: number; achievements: number };

/** Новый демо-игрок со всей историей. Бросает ошибку вне демо-окружения. */
export async function createDemoPlayer(db: Db, now = new Date()): Promise<DemoPlayer> {
  assertDemoMode();
  const today = mskDayKey(now);
  const start = mskDayStart(addDays(today, -demo.historyDays));

  const publicId = await pickUniquePublicId(async (id) => Boolean(await db.user.findUnique({ where: { publicId: id }, select: { id: true } })));
  // createdAt — настоящий: по нему worker-demo удаляет игрока через demo.playerTtlHours
  const user = await db.user.create({
    data: { email: `demo-${publicId}@${DEMO_EMAIL_DOMAIN}`, emailVerified: true, name: "", image: null, publicId },
    select: { id: true },
  });
  const userId = user.id;
  try {
    await initPlayerState(db, userId, publicId);
    const portfolio = await db.portfolio.update({ where: { userId }, data: { createdAt: start }, select: { id: true } });
    await db.ledgerEntry.updateMany({ where: { userId, idempotencyKey: "start_capital" }, data: { createdAt: start } });

    const joined = new Date(start.getTime() + 15 * HOUR);
    await db.consentRecord.createMany({
      data: LEGAL_DOC_IDS.map((document) => ({ userId, document, version: authConfig.consentVersion, acceptedAt: joined })),
    });
    const nickname = await setNickname(db, userId, {
      nicknameStatus: "APPROVED",
      // Ник можно сменить сразу: последняя «смена» — раньше, чем кулдаун
      nicknameChangedAt: new Date(start.getTime() - 31 * 24 * HOUR),
      ageConfirmedAt: joined,
      consentAcceptedAt: joined,
      consentVersion: authConfig.consentVersion,
      surveyStyle: "EXPLORER",
      knowledgeLevel: "INTERMEDIATE",
      surveyDoneAt: joined,
      onboardingDoneAt: joined,
      baseLook: randomLook(),
      createdAt: joined,
    });
    await grantCharacterCoins(db, userId);
    await db.ledgerEntry.updateMany({ where: { userId, idempotencyKey: "character_created" }, data: { createdAt: joined } });
    // ОФЗ в демо-портфеле: облигации открыты сразу, хотя по курсу их открывает финальный тест блока «Акции»
    await db.assetClassUnlock.create({ data: { userId, assetClass: "BOND", unlockedAt: joined } });

    const ctx: Ctx = { db, userId, portfolioId: portfolio.id, today, activity: new Set() };
    await seedLearning(ctx);
    await seedStreak(ctx);
    const { stocks, bond, rest } = await seedPortfolio(ctx);
    await seedSnapshots(ctx);
    const achievements = await seedAchievements(ctx);

    // Жильё — по уровню, без окна «Новое жильё»; потом вещи (интерьер встаёт, если есть место)
    const wallet = await db.wallet.findUniqueOrThrow({ where: { userId }, select: { level: true } });
    await db.profile.update({ where: { userId }, data: { housingStage: housingStageForLevel(wallet.level) } });
    for (const [i, code] of demo.wardrobeItems.entries()) {
      await buyItem(db, userId, code, atDay(today, 8 - i * 2, 20));
    }

    // Избранное и одна активная лимитная заявка на покупку бумаги, которой ещё нет в портфеле
    const favorites = [stocks[0], stocks[2], bond, rest[0]].filter((x): x is InstrumentRow => Boolean(x));
    await db.favorite.createMany({ data: favorites.map((f) => ({ userId, instrumentId: f.id })), skipDuplicates: true });
    const target = rest[0] ?? stocks[1];
    if (target) await placeDemoLimit(db, userId, target.secid, now);

    return { userId, nickname, level: wallet.level, achievements };
  } catch (error) {
    // Наполовину созданный игрок никому не нужен
    await db.user.delete({ where: { id: userId } }).catch(() => undefined);
    throw error;
  }
}

async function placeDemoLimit(db: Db, userId: string, secid: string, now: Date) {
  const quote = await db.quote.findFirst({ where: { instrument: { secid } }, select: { last: true } });
  if (!quote || quote.last.lte(0)) return;
  const price = quote.last.mul(1 - demo.limitOrder.discount).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
  try {
    await placeOrder(db, userId, { secid, side: "BUY", type: "LIMIT", lots: demo.limitOrder.lots, price: price.toString(), clientOrderId: randomUUID() }, now);
  } catch (error) {
    // Нет цены или заявку не принять (например, данные устарели) — демо и без неё полноценное
    console.warn("Демо: лимитная заявка не выставлена:", error instanceof Error ? error.message : error);
  }
}
