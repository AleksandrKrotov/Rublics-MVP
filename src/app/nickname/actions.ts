"use server";

import { redirect } from "next/navigation";
import { profile as profileConfig } from "@/config/economy";
import { parseInput } from "@/lib/action-input";
import { db } from "@/lib/db";
import { nicknameInput } from "@/lib/nickname/input";
import { checkNickname } from "@/lib/nickname/validate";
import { requireReadyPlayer } from "@/lib/player";

const DAY_MS = 24 * 60 * 60 * 1000;

const formatDate = (d: Date) =>
  d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "Europe/Moscow" });

const cooldownError = (changedAt: Date) => ({
  ok: false as const,
  error: `Ник можно сменить ${formatDate(new Date(changedAt.getTime() + profileConfig.nickname.changeCooldownDays * DAY_MS))}.`,
});

/**
 * Выбор ника. Первый выбор (после Миссии №1, вместо «Игрок_NNNN») — без ограничений;
 * дальше смена не чаще раза в N дней. Прошёл автофильтр → ник сразу активен (APPROVED);
 * ручная проверка — по жалобе.
 */
export async function setNickname(raw: string) {
  const user = await requireReadyPlayer();
  const parsed = parseInput(nicknameInput, raw);
  if (!parsed.ok) return parsed;
  const check = checkNickname(parsed.data);
  if (!check.ok) return { ok: false as const, error: check.message };

  const current = await db.profile.findUniqueOrThrow({
    where: { userId: user.id },
    select: { nickname: true, nicknameStatus: true, nicknameChangedAt: true },
  });
  const firstChoice = current.nicknameStatus === "TEMP";

  if (!firstChoice && current.nicknameChangedAt) {
    const allowedAt = new Date(current.nicknameChangedAt.getTime() + profileConfig.nickname.changeCooldownDays * DAY_MS);
    if (allowedAt > new Date()) return cooldownError(current.nicknameChangedAt);
  }
  if (current.nickname === check.nickname && !firstChoice) redirect("/");

  // Атомарно: меняем, только если с момента проверки ник никто не поменял
  // (иначе два параллельных запроса оба прошли бы проверку «раз в 30 дней»).
  const now = new Date();
  const updated = await db.profile.updateMany({
    where: firstChoice
      ? { userId: user.id, nicknameStatus: "TEMP" }
      : { userId: user.id, nicknameChangedAt: current.nicknameChangedAt },
    data: {
      nickname: check.nickname,
      nicknameLower: check.nickname.toLowerCase(),
      nicknameStatus: "APPROVED",
      nicknameRejectReason: null,
      nicknameChangedAt: now,
    },
  });
  if (updated.count === 0) return cooldownError(now);
  redirect("/");
}
