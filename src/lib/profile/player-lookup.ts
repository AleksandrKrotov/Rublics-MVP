// Поиск игрока по нику для /players/[ник] — общий для страницы и proxy (настоящий 404 до начала стриминга).
// Только база, без тяжёлых зависимостей: proxy подключает этот файл.
import "server-only";
import { profile as cfg } from "@/config/economy";
import { db } from "@/lib/db";
import { nicknameKey } from "@/lib/nickname/rules";

/** Ник из адреса (/players/[ник]) — до разумной длины. */
export function decodeNicknameParam(raw: string) {
  let nick: string;
  try {
    nick = decodeURIComponent(raw);
  } catch {
    return null;
  }
  nick = nick.trim();
  return nick.length > 0 && nick.length <= cfg.maxNicknameParamLength ? nick : null;
}

const select = {
  userId: true,
  nickname: true,
  baseLook: true,
  consentAcceptedAt: true,
  onboardingDoneAt: true,
  deletionRequestedAt: true,
  user: { select: { kind: true } },
} as const;

/**
 * Профиль по нику из адреса: выбранный ник — по уникальному ключу без учёта регистра,
 * временный «Игрок_NNNN» — только если он один такой.
 */
export async function findProfileByNickname(raw: string) {
  const nick = decodeNicknameParam(raw);
  if (!nick) return null;
  const found = await db.profile.findUnique({ where: { nicknameKey: nicknameKey(nick) }, select });
  if (found) return found;
  const temp = await db.profile.findMany({
    where: { nicknameKey: null, nickname: { equals: nick, mode: "insensitive" } },
    select,
    take: 2,
  });
  return temp.length === 1 ? temp[0] : null;
}

/** Игрок дошёл до разделов (согласие, опрос пройден или пропущен, персонаж) — его профиль можно открыть. Демо-трейдер — всегда. */
export function isListedProfile(p: NonNullable<Awaited<ReturnType<typeof findProfileByNickname>>>) {
  return p.user.kind === "DEMO_TRADER" || Boolean(p.consentAcceptedAt && p.baseLook && p.onboardingDoneAt);
}

/** Для proxy: есть ли такой игрок (свой ник тоже есть — страница перенаправит на /profile). */
export async function playerExists(raw: string) {
  const p = await findProfileByNickname(raw);
  return p != null && isListedProfile(p);
}
