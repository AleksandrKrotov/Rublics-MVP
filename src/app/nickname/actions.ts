"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { profile as profileConfig } from "@/config/economy";
import { db } from "@/lib/db";
import { checkNickname } from "@/lib/nickname/validate";
import { requireUser } from "@/lib/session";

const DAY_MS = 24 * 60 * 60 * 1000;

const formatDate = (d: Date) =>
  d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "Europe/Moscow" });

/**
 * Выбор ника. Первый выбор (после Миссии №1, вместо «Игрок_NNNN») — без ограничений;
 * дальше смена не чаще раза в N дней. Прошёл автофильтр → ник сразу активен (APPROVED);
 * ручная проверка — по жалобе.
 */
export async function setNickname(raw: string) {
  const user = await requireUser();
  const check = checkNickname(z.string().max(64).parse(raw));
  if (!check.ok) return { ok: false as const, error: check.message };

  const current = await db.profile.findUniqueOrThrow({
    where: { userId: user.id },
    select: { nickname: true, nicknameStatus: true, nicknameChangedAt: true },
  });

  if (current.nicknameStatus !== "TEMP" && current.nicknameChangedAt) {
    const allowedAt = new Date(
      current.nicknameChangedAt.getTime() + profileConfig.nickname.changeCooldownDays * DAY_MS,
    );
    if (allowedAt > new Date()) {
      return { ok: false as const, error: `Ник можно сменить ${formatDate(allowedAt)}.` };
    }
  }

  if (current.nickname === check.nickname && current.nicknameStatus !== "TEMP") {
    redirect("/");
  }

  await db.profile.update({
    where: { userId: user.id },
    data: {
      nickname: check.nickname,
      nicknameLower: check.nickname.toLowerCase(),
      nicknameStatus: "APPROVED",
      nicknameRejectReason: null,
      nicknameChangedAt: new Date(),
    },
  });
  redirect("/");
}
