// Данные профиля (макеты «13», «13.2», «13.3», «15.5»): шапка, статистика, события, портфель, обучение.
// Только из того, что уже есть: кошелёк XP, серия, прогресс обучения, попытки тестов, сделки, портфель.
// Монеты — Wallet.coins; достижения — src/lib/achievements; персонаж — Profile.baseLook;
// надетые предметы и жильё — src/lib/wardrobe.
import "server-only";
import { levelForXp, levels, profile as cfg } from "@/config/economy";
import { defaultLook, parseLook } from "@/content/character";
import { db } from "@/lib/db";
import { getLearningOverview } from "@/lib/learning/service";
import { examHref, stepHref, type PathBlock } from "@/lib/learning/path";
import { testPassed } from "@/lib/learning/scoring";
import { getPortfolioView } from "@/lib/market/queries";
import { addDays, dayKeyToDbDate, mskDayKey, mskDayStart } from "@/lib/market/time";
import { EXTERNAL_RUBLIK_SOURCES } from "@/lib/portfolio/flows";
import { portfolioStrengthOf, type StrengthHolding } from "@/lib/profile/strength";
import { housingOf } from "@/content/housing";
import { getWardrobeState } from "@/lib/wardrobe/service";
import { outfitColors, resolveOutfit } from "@/lib/wardrobe/rules";

/** Шапка профиля: ник, уровень, XP, серия, дата регистрации. */
export async function getProfileHeader(userId: string) {
  const [user, overview, streak, wallet, wardrobe] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { publicId: true, createdAt: true, profile: { select: { nickname: true, baseLook: true } } },
    }),
    getLearningOverview(userId),
    db.streak.findUnique({ where: { userId }, select: { best: true } }),
    db.wallet.findUnique({ where: { userId }, select: { coins: true } }),
    getWardrobeState(db, userId),
  ]);
  const outfit = resolveOutfit(wardrobe.owned, wardrobe.housing.stage);
  return {
    coins: wallet?.coins ?? 0,
    nickname: user.profile?.nickname ?? "",
    look: parseLook(user.profile?.baseLook) ?? defaultLook,
    outfit: outfitColors(outfit),
    home: {
      stage: wardrobe.housing.stage,
      name: housingOf(wardrobe.housing.stage).name,
      interior: Object.fromEntries(Object.entries(outfit.interior).map(([slot, item]) => [slot, item.code])),
    },
    publicId: user.publicId,
    joinedAt: user.createdAt,
    level: overview.level,
    streak: { ...overview.streak, best: Math.max(streak?.best ?? 0, overview.streak.current) },
    overview,
  };
}

export type ProfileEvent = {
  key: string;
  kind: "lesson" | "test" | "quest" | "exam" | "level" | "buy" | "sell";
  text: string;
  at: Date;
  /** Класс бумаги сделки — для чужого профиля, где названий и количества нет. */
  assetType?: string;
};

/** Шаг пройден настолько, чтобы считаться сделанным (как на дорожке: урок — после любой попытки теста). */
const stepDone = (s: PathBlock["steps"][number]) => s.status === "passed" || (s.kind === "LESSON" && s.status === "attempted");

/** «Обзор»: статистика, прочность, последние события. */
export async function getProfileOverview(userId: string) {
  const header = await getProfileHeader(userId);
  const { path, current } = header.overview;
  const steps = path.flatMap((b) => b.steps);
  const stepById = new Map(steps.map((s) => [s.id, s]));
  const blockById = new Map(path.map((b) => [b.id, b]));
  const n = cfg.recentEvents;

  const portfolio = await db.portfolio.findUnique({ where: { userId }, select: { id: true } });
  const pid = portfolio?.id ?? "";

  const [attempts, progress, exams, xpEntries, trades, tradeCount, positions] = await Promise.all([
    db.testAttempt.findMany({
      where: { userId, finishedAt: { not: null } },
      select: { kind: true, lessonId: true, correct: true, total: true },
    }),
    db.lessonProgress.findMany({
      where: { userId, OR: [{ readAt: { not: null } }, { passedAt: { not: null } }] },
      select: { lessonId: true, readAt: true, passedAt: true },
    }),
    db.ledgerEntry.findMany({
      where: { userId, idempotencyKey: { startsWith: "exam:" } },
      select: { idempotencyKey: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: n,
    }),
    db.ledgerEntry.findMany({
      where: { userId, currency: "XP" },
      select: { id: true, amount: true, balanceAfter: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
    db.trade.findMany({
      where: { portfolioId: pid, OR: [{ note: null }, { note: { not: "REDEMPTION" } }] },
      select: { id: true, side: true, quantity: true, executedAt: true, instrument: { select: { name: true, type: true } } },
      orderBy: { executedAt: "desc" },
      take: n,
    }),
    db.trade.count({ where: { portfolioId: pid, OR: [{ note: null }, { note: { not: "REDEMPTION" } }] } }),
    loadHoldings(pid),
  ]);

  // ── Статистика ──
  const lessonsDone = steps.filter((s) => s.kind === "LESSON" && stepDone(s)).length;
  const answered = attempts.reduce((a, t) => a + t.total, 0);
  const correct = attempts.reduce((a, t) => a + t.correct, 0);
  const passedTests = new Set(
    attempts.filter((a) => a.kind === "TEST" && a.lessonId && testPassed(a.correct, a.total)).map((a) => a.lessonId),
  );
  const examsPassed = path.filter((b) => b.exam?.status === "passed").length;

  // ── События (без убытков: сделки — без результата) ──
  const events: ProfileEvent[] = [];
  for (const p of progress) {
    const s = stepById.get(p.lessonId);
    if (!s) continue;
    if (s.kind === "LESSON" && p.readAt) events.push({ key: `l:${s.id}`, kind: "lesson", text: `Пройден урок «${s.title}»`, at: p.readAt });
    if (s.kind === "TEST" && p.passedAt) events.push({ key: `t:${s.id}`, kind: "test", text: `Сдан тест «${s.title}»`, at: p.passedAt });
    if (s.kind === "QUEST" && p.passedAt) events.push({ key: `q:${s.id}`, kind: "quest", text: `Пройден квест «${s.title}»`, at: p.passedAt });
  }
  for (const e of exams) {
    const b = blockById.get(e.idempotencyKey!.slice("exam:".length));
    if (b) events.push({ key: `e:${b.id}`, kind: "exam", text: `Сдан финальный тест блока «${b.title}»`, at: e.createdAt });
  }
  for (const e of xpEntries) {
    const after = Number(e.balanceAfter);
    const before = after - Number(e.amount);
    const lv = levelForXp(after);
    if (lv > levelForXp(before)) {
      events.push({ key: `lv:${e.id}`, kind: "level", text: `Новый уровень: ${lv} · ${levels.titles[lv - 1]}`, at: e.createdAt });
    }
  }
  for (const t of trades) {
    events.push({
      key: `tr:${t.id}`,
      kind: t.side === "BUY" ? "buy" : "sell",
      text: `${t.side === "BUY" ? "Покупка" : "Продажа"}: ${t.instrument.name}, ${t.quantity} шт`,
      at: t.executedAt,
      assetType: t.instrument.type,
    });
  }
  events.sort((a, b) => b.at.getTime() - a.at.getTime());

  return {
    header,
    stats: {
      lessonsDone,
      correctPct: answered > 0 ? Math.round((correct / answered) * 100) : null,
      bestStreak: header.streak.best,
      trades: tradeCount,
      examsPassed,
      testsPassed: passedTests.size,
    },
    strength: portfolioStrengthOf(positions),
    events: events.slice(0, n),
    /** Следующий шаг обучения — для подсказок нового игрока. */
    nextStep: current ? { title: current.step?.title ?? current.block.title, href: current.href } : null,
  };
}

/** Бумаги портфеля для прочности: стоимость = (цена + НКД) × штук, как в Портфеле. */
async function loadHoldings(portfolioId: string): Promise<StrengthHolding[]> {
  if (!portfolioId) return [];
  const rows = await db.position.findMany({
    where: { portfolioId, quantity: { gt: 0 } },
    select: {
      quantity: true,
      avgPrice: true,
      instrument: { select: { type: true, sector: true, accruedInterest: true, quote: { select: { last: true } } } },
    },
  });
  return rows.map((p) => {
    const price = Number(p.instrument.quote?.last ?? p.avgPrice);
    const accrued = p.instrument.type === "BOND" ? Number(p.instrument.accruedInterest ?? 0) : 0;
    return { type: p.instrument.type, sector: p.instrument.sector, value: (price + accrued) * p.quantity };
  });
}

/** «Портфель»: динамика, структура по направлениям, прочность, крупнейшие позиции. */
export async function getProfilePortfolio(userId: string, now = new Date()) {
  const view = await getPortfolioView(userId);
  if (!view) return null;
  const portfolio = await db.portfolio.findUniqueOrThrow({ where: { userId }, select: { id: true, createdAt: true } });

  const instruments = await db.instrument.findMany({
    where: { secid: { in: view.positions.map((p) => p.secid) } },
    select: { secid: true, sector: true },
  });
  const sectorBySecid = new Map(instruments.map((i) => [i.secid, i.sector]));
  const holdings: StrengthHolding[] = view.positions
    .filter((p) => p.quantity > 0)
    .map((p) => ({ type: p.type, sector: sectorBySecid.get(p.secid) ?? null, value: Number(p.value) }));
  const strength = portfolioStrengthOf(holdings);
  const invested = holdings.reduce((s, h) => s + h.value, 0);

  const positions = view.positions
    .filter((p) => p.quantity > 0)
    .map((p) => ({
      secid: p.secid,
      type: p.type,
      name: p.name,
      quantity: p.quantity,
      share: invested > 0 ? Number(p.value) / invested : 0,
      dayPct: p.day.pct,
    }))
    .sort((a, b) => b.share - a.share);

  // ── Динамика: ночные снимки + стоимость сейчас ──
  const total = Number(view.total);
  const todayKey = mskDayKey(now);
  const monthKey = addDays(todayKey, -cfg.monthDays);
  const snaps = await db.dailySnapshot.findMany({
    where: { portfolioId: portfolio.id, date: { lt: dayKeyToDbDate(todayKey) } },
    orderBy: { date: "asc" },
    select: { date: true, totalValue: true },
  });
  const deposits = Number(view.total) - Number(view.allTime.abs);
  const allPoints = [deposits, ...snaps.map((s) => Number(s.totalValue)), total];

  const monthSnaps = snaps.filter((s) => s.date >= dayKeyToDbDate(monthKey));
  let month: { abs: number; pct: number | null; points: number[] } = { abs: Number(view.allTime.abs), pct: view.allTime.pct, points: allPoints };
  if (portfolio.createdAt < mskDayStart(monthKey) && monthSnaps.length > 0) {
    const base = Number(monthSnaps[0].totalValue);
    const baseEnd = mskDayStart(addDays(monthSnaps[0].date.toISOString().slice(0, 10), 1));
    const flows = Number(
      (
        await db.ledgerEntry.aggregate({
          where: { portfolioId: portfolio.id, currency: "RUBLIK", source: { in: EXTERNAL_RUBLIK_SOURCES }, createdAt: { gte: baseEnd } },
          _sum: { amount: true },
        })
      )._sum.amount ?? 0,
    );
    const abs = total - base - flows;
    month = { abs, pct: base + flows > 0 ? (abs / (base + flows)) * 100 : null, points: [...monthSnaps.map((s) => Number(s.totalValue)), total] };
  }

  return {
    total,
    anyStale: view.anyStale,
    lastSyncedAt: view.lastSyncedAt,
    periods: {
      month,
      allTime: { abs: Number(view.allTime.abs), pct: view.allTime.pct as number | null, points: allPoints },
    },
    strength,
    positions,
  };
}
export type ProfilePortfolio = NonNullable<Awaited<ReturnType<typeof getProfilePortfolio>>>;

/** «Обучение»: текущий блок, карта пути, результаты тестов, темы для повторения. */
export async function getProfileLearning(userId: string) {
  const header = await getProfileHeader(userId);
  const { path, current } = header.overview;
  const stepById = new Map(path.flatMap((b) => b.steps.map((s) => [s.id, s] as const)));
  const blockById = new Map(path.map((b) => [b.id, b]));

  const attempts = await db.testAttempt.findMany({
    where: { userId, finishedAt: { not: null } },
    select: { kind: true, lessonId: true, blockId: true, correct: true, total: true, finishedAt: true },
    orderBy: { finishedAt: "desc" },
  });

  // Последняя попытка по каждому тесту
  const latest = new Map<string, (typeof attempts)[number]>();
  for (const a of attempts) {
    const key = a.kind === "EXAM" ? `e:${a.blockId}` : `t:${a.lessonId}`;
    if (!latest.has(key)) latest.set(key, a);
  }

  const tests = [...latest.values()].flatMap((a) => {
    if (a.kind === "EXAM") {
      const b = a.blockId ? blockById.get(a.blockId) : undefined;
      if (!b) return [];
      return [{
        key: `e:${b.id}`,
        title: `Финальный тест · ${b.title}`,
        at: a.finishedAt!,
        score: `${a.total ? Math.round((a.correct / a.total) * 100) : 0}%`,
        passed: testPassed(a.correct, a.total),
      }];
    }
    const s = a.lessonId ? stepById.get(a.lessonId) : undefined;
    if (!s) return [];
    return [{
      key: `t:${s.id}`,
      title: s.kind === "TEST" ? s.title : `Тест · ${s.title}`,
      at: a.finishedAt!,
      score: `${a.correct} из ${a.total}`,
      passed: testPassed(a.correct, a.total),
    }];
  });

  const review = [...latest.values()]
    .filter((a) => a.kind === "TEST" && a.lessonId && a.correct < a.total)
    .flatMap((a) => {
      const s = stepById.get(a.lessonId!);
      if (!s) return [];
      const mistakes = a.total - a.correct;
      return [{ key: s.id, title: s.title, href: stepHref(s), mistakes, total: a.total }];
    })
    .slice(0, cfg.reviewTopics);

  const blocks = path.map((b) => {
    const steps = b.steps.filter((s) => !s.comingSoon);
    const done = steps.filter(stepDone).length;
    return {
      id: b.id,
      title: b.title,
      done: b.done,
      unlocked: b.unlocked,
      lockedBy: b.lockedBy,
      stepsTotal: steps.length + (b.exam && b.exam.status !== "soon" ? 1 : 0),
      stepsDone: done + (b.exam?.status === "passed" ? 1 : 0),
      examBest: b.exam?.best ?? null,
      examHref: b.exam ? examHref(b.slug) : null,
    };
  });
  const activeId = current?.block.id ?? blocks.find((b) => b.unlocked && !b.done)?.id ?? null;

  return {
    header,
    current: current ? { href: current.href } : null,
    active: blocks.find((b) => b.id === activeId) ?? null,
    activeIndex: blocks.findIndex((b) => b.id === activeId),
    blocks,
    tests: tests.slice(0, cfg.recentTests),
    review,
  };
}
