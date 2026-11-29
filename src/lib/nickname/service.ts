// Смена ника в БД: уникальность без учёта регистра (Profile.nicknameKey, уникальный индекс) и «раз в N дней».
import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db-client";
import { generateNickname } from "@/lib/nickname/generate";
import {
  canChangeNickname,
  checkChosenNickname,
  formatDayMonth,
  nicknameChangeAvailableAt,
  nicknameKey,
  TAKEN_MESSAGE,
} from "@/lib/nickname/rules";
import { profile as profileConfig } from "@/config/economy";

type Tx = Prisma.TransactionClient | Db;
export type NicknameResult = { ok: true; nickname: string } | { ok: false; error: string };

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function isNicknameTaken(db: Tx, nickname: string, exceptUserId?: string) {
  const found = await db.profile.findUnique({ where: { nicknameKey: nicknameKey(nickname) }, select: { userId: true } });
  return Boolean(found && found.userId !== exceptUserId);
}

/** Свободные варианты для экрана выбора ника. */
export async function suggestNicknames(db: Db, count = profileConfig.nickname.suggestions): Promise<string[]> {
  const candidates = [...new Set(Array.from({ length: count * 3 }, () => generateNickname()))];
  const taken = await db.profile.findMany({
    where: { nicknameKey: { in: candidates.map(nicknameKey) } },
    select: { nicknameKey: true },
  });
  const takenSet = new Set(taken.map((t) => t.nicknameKey));
  return candidates.filter((c) => !takenSet.has(nicknameKey(c))).slice(0, count);
}

/**
 * Выбор или смена ника. Временный ник меняется без ограничений, выбранный — не чаще раза в N дней.
 * Атомарно: обновляем, только если с момента чтения ник никто не поменял (параллельные запросы),
 * совпадение с чужим ником ловит уникальный индекс.
 */
export async function changeNickname(db: Tx, userId: string, raw: string, now = new Date()): Promise<NicknameResult> {
  const check = checkChosenNickname(raw);
  if (!check.ok) return { ok: false, error: check.message };

  const current = await db.profile.findUniqueOrThrow({
    where: { userId },
    select: { nickname: true, nicknameStatus: true, nicknameChangedAt: true },
  });
  if (current.nicknameStatus !== "TEMP" && current.nickname === check.nickname) {
    return { ok: false, error: "Это твой текущий ник." };
  }
  if (!canChangeNickname(current, now)) {
    return { ok: false, error: `Ник можно сменить ${formatDayMonth(nicknameChangeAvailableAt(current)!)}.` };
  }
  if (await isNicknameTaken(db, check.nickname, userId)) return { ok: false, error: TAKEN_MESSAGE };

  try {
    const updated = await db.profile.updateMany({
      where:
        current.nicknameStatus === "TEMP"
          ? { userId, nicknameStatus: "TEMP" }
          : { userId, nicknameChangedAt: current.nicknameChangedAt },
      data: {
        nickname: check.nickname,
        nicknameLower: nicknameKey(check.nickname),
        nicknameKey: nicknameKey(check.nickname),
        nicknameStatus: "APPROVED",
        nicknameRejectReason: null,
        nicknameChangedAt: now,
      },
    });
    if (updated.count === 0) {
      return { ok: false, error: "Ник только что изменился. Обнови страницу." };
    }
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, error: TAKEN_MESSAGE };
    throw e;
  }
  return { ok: true, nickname: check.nickname };
}
