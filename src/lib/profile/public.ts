// Профиль другого игрока (макеты «14»–«14.3»): только то, что видно всем.
// Видно: ник, персонаж, жильё, уровень и название (без XP), серия, «С нами с…», витрина и полученные
// достижения (без закрытых и скрытых), статистика, прочность, доли портфеля в процентах, события без сумм,
// пройденные блоки и шаги. Не видно: монеты, баланс, суммы, прибыль и убытки, почта, id, настройки,
// результаты и ошибки тестов. Данные собираются здесь и только в «публичной» форме — в страницу не попадает лишнее.
import "server-only";
import { profile as cfg } from "@/config/economy";
import { db } from "@/lib/db";
import { getAchievements, showcaseOf, type AchievementItem } from "@/lib/achievements/queries";
import { findProfileByNickname, isListedProfile } from "@/lib/profile/player-lookup";
import { getProfileHeader, getProfileLearning, getProfileOverview, type ProfileEvent } from "@/lib/profile/service";
import { portfolioStrengthOf, type StrengthHolding } from "@/lib/profile/strength";

/** Названия бумаг чужого портфеля. Настройки приватности ещё нет — по умолчанию игрок их не открывает. */
const SHOW_SECURITY_NAMES = false;

export type PlayerLookup =
  | { state: "missing" }
  | { state: "self" }
  | { state: "unavailable"; nickname: string }
  | { state: "ok"; userId: string; nickname: string; demo: boolean };

/**
 * Найти игрока по нику. viewerId — только из сессии.
 * Выбранный ник — по уникальному ключу без учёта регистра; временный «Игрок_NNNN» — только если он один такой.
 * Не дошёл до разделов (нет согласия, персонажа или теста) — как будто его нет.
 * Ждёт удаления или кто-то из двоих заблокировал другого — «Профиль недоступен».
 */
export async function findPlayerByNickname(raw: string, viewerId: string): Promise<PlayerLookup> {
  const found = await findProfileByNickname(raw);
  if (!found) return { state: "missing" };
  if (found.userId === viewerId) return { state: "self" };
  const demo = found.user.kind === "DEMO_TRADER";
  if (!isListedProfile(found)) return { state: "missing" };
  if (found.deletionRequestedAt) return { state: "unavailable", nickname: found.nickname };
  const blocked = await db.block.findFirst({
    where: {
      OR: [
        { blockerId: viewerId, blockedId: found.userId },
        { blockerId: found.userId, blockedId: viewerId },
      ],
    },
    select: { id: true },
  });
  if (blocked) return { state: "unavailable", nickname: found.nickname };
  return { state: "ok", userId: found.userId, nickname: found.nickname, demo };
}

/** Шапка и «Обзор». */
export async function getPublicOverview(userId: string, demo: boolean) {
  const [data, achievements] = await Promise.all([getProfileOverview(userId), getAchievements(userId)]);
  const got = publicAchievements(achievements);
  return {
    header: publicHeader(data.header, demo),
    showcase: showcaseOf(got).filter((a) => a != null).map(publicTile),
    achievementsCount: got.length,
    stats: data.stats,
    // Советы прочности обращены к владельцу («добавь…») — здесь только звёзды и число направлений
    strength: data.strength ? { stars: data.strength.stars, directions: data.strength.directions.length } : null,
    events: data.events.map(publicEvent),
  };
}

/** Шапка: без монет, XP, publicId и данных обучения. */
function publicHeader(h: Awaited<ReturnType<typeof getProfileHeader>>, demo: boolean) {
  return {
    nickname: h.nickname,
    look: h.look,
    outfit: h.outfit,
    home: h.home,
    joinedAt: h.joinedAt,
    level: { level: h.level.level, title: h.level.title },
    streak: { current: h.streak.current },
    demo,
  };
}
export type PublicHeader = ReturnType<typeof publicHeader>;

/** Только шапка — для вкладок «Достижения», «Портфель», «Обучение». */
export async function getPublicHeader(userId: string, demo: boolean) {
  return publicHeader(await getProfileHeader(userId), demo);
}

/** Только полученные и не скрытые; без прогресса и ссылок на разбор ошибок. */
function publicAchievements(items: AchievementItem[]) {
  return items.filter((a) => a.unlockedAt && !a.hidden);
}

function publicTile(a: AchievementItem) {
  return {
    code: a.code,
    title: a.title,
    description: a.description,
    rarity: a.rarity,
    hidden: false,
    target: a.target,
    progress: a.target ?? a.progress,
    unlockedAt: a.unlockedAt,
    showcaseSlot: a.showcaseSlot,
  };
}
export type PublicAchievement = ReturnType<typeof publicTile>;

/** Достижения: полученные, по порядку каталога. */
export async function getPublicAchievements(userId: string) {
  return publicAchievements(await getAchievements(userId)).map(publicTile);
}

const ASSET_WORD: Record<string, string> = { STOCK: "акций", BOND: "облигаций" };

/** Сделка — без названия и количества (названия бумаг игрок не открывал), остальное — как есть. */
function publicEvent(e: ProfileEvent): Omit<ProfileEvent, "assetType"> {
  const { assetType, ...rest } = e;
  if (e.kind !== "buy" && e.kind !== "sell") return rest;
  const what = ASSET_WORD[assetType ?? ""] ?? "бумаг";
  return { ...rest, text: `${e.kind === "buy" ? "Покупка" : "Продажа"} ${what}` };
}

/** Портфель: доли по направлениям и по бумагам в процентах, число бумаг. Без сумм и результата. */
export async function getPublicPortfolio(userId: string) {
  const portfolio = await db.portfolio.findUnique({ where: { userId }, select: { id: true } });
  const rows = portfolio
    ? await db.position.findMany({
        where: { portfolioId: portfolio.id, quantity: { gt: 0 } },
        select: {
          quantity: true,
          avgPrice: true,
          instrument: {
            select: { secid: true, shortName: true, type: true, sector: true, accruedInterest: true, quote: { select: { last: true } } },
          },
        },
      })
    : [];
  // Стоимость = (цена + НКД) × штук, как в Портфеле; наружу — только доли
  const values = rows.map((p) => {
    const price = Number(p.instrument.quote?.last ?? p.avgPrice);
    const accrued = p.instrument.type === "BOND" ? Number(p.instrument.accruedInterest ?? 0) : 0;
    return { secid: p.instrument.secid, name: p.instrument.shortName, type: p.instrument.type, sector: p.instrument.sector, value: (price + accrued) * p.quantity };
  });
  const strength = portfolioStrengthOf(values.map((v): StrengthHolding => ({ type: v.type, sector: v.sector, value: v.value })));
  const invested = values.reduce((s, v) => s + v.value, 0);
  const top = values
    .map((v) => ({ ...v, share: invested > 0 ? v.value / invested : 0 }))
    .sort((a, b) => b.share - a.share)
    .slice(0, cfg.publicTopPositions)
    .map((v, i) => ({
      key: SHOW_SECURITY_NAMES ? v.secid : `p${i + 1}`,
      label: SHOW_SECURITY_NAMES ? v.name : `Бумага ${i + 1}`,
      share: v.share,
    }));
  return {
    directions: strength?.directions.map((d) => ({ label: d.label, share: d.share })) ?? [],
    top,
    count: values.length,
    namesHidden: !SHOW_SECURITY_NAMES,
    strength: strength ? { stars: strength.stars } : null,
  };
}

/** Обучение: текущий блок и карта пути — пройденные блоки и шаги, медаль за финальный тест. Без баллов и ошибок. */
export async function getPublicLearning(userId: string, demo: boolean) {
  const data = await getProfileLearning(userId);
  const blocks = data.blocks.map((b) => ({
    id: b.id,
    title: b.title,
    done: b.done,
    unlocked: b.unlocked,
    stepsDone: b.stepsDone,
    stepsTotal: b.stepsTotal,
    medal: b.done && b.examBest != null ? (b.examBest >= 1 ? ("gold" as const) : ("silver" as const)) : null,
  }));
  return {
    header: publicHeader(data.header, demo),
    active: data.active ? { title: data.active.title, index: data.activeIndex, done: data.active.done } : null,
    blocks,
  };
}
