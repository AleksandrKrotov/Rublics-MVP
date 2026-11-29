"use server";

import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { lookSchema } from "@/content/character";
import { parseInput } from "@/lib/action-input";
import { grantCharacterCoins } from "@/lib/coins";
import { db } from "@/lib/db";
import { nicknameInput } from "@/lib/nickname/input";
import { changeNickname } from "@/lib/nickname/service";
import { pendingEntryStep, requireConsentedPlayer, requireReadyPlayer } from "@/lib/player";
import { safeNextPath, stepWithNext } from "@/lib/safe-redirect";

const createInput = z
  .object({
    look: lookSchema,
    nickname: nicknameInput.optional(),
    next: z.string().max(2048).optional(),
  })
  .strict();

/**
 * Создание персонажа (макет «15.3»): образ, ник (если ещё временный) и +монеты один раз
 * (grantCharacterCoins, ключ character_created). Повтор после создания образ не меняет и монет не даёт.
 */
export async function createCharacter(raw: z.input<typeof createInput>) {
  const { user, profile } = await requireConsentedPlayer();
  const parsed = parseInput(createInput, raw);
  if (!parsed.ok) return parsed;
  const { look, nickname, next } = parsed.data;

  const current = await db.profile.findUniqueOrThrow({
    where: { userId: user.id },
    select: { nickname: true, nicknameStatus: true },
  });
  let finalNickname = current.nickname;

  if (!profile.baseLook) {
    // Ник выбирается здесь, пока он временный «Игрок_NNNN»; дальше — смена в настройках
    if (current.nicknameStatus === "TEMP") {
      if (!nickname) return { ok: false as const, error: "Выбери ник." };
      const res = await changeNickname(db, user.id, nickname);
      if (!res.ok) return { ok: false as const, error: res.error, field: "nickname" as const };
      finalNickname = res.nickname;
    }
    // baseLook: null — параллельный запрос образ не перезапишет
    await db.profile.updateMany({ where: { userId: user.id, baseLook: { equals: Prisma.DbNull } }, data: { baseLook: look } });
  }

  const { coins } = await grantCharacterCoins(db, user.id);
  const step = await pendingEntryStep(user.id);
  return {
    ok: true as const,
    nickname: finalNickname,
    coins,
    nextHref: step ? stepWithNext(step, next) : safeNextPath(next ?? null),
  };
}

const lookInput = z.object({ look: lookSchema }).strict();

/** «Изменить образ» в профиле: только образ, без ника и без монет. */
export async function updateLook(raw: z.input<typeof lookInput>) {
  const user = await requireReadyPlayer();
  const parsed = parseInput(lookInput, raw);
  if (!parsed.ok) return parsed;
  await db.profile.update({ where: { userId: user.id }, data: { baseLook: parsed.data.look } });
  return { ok: true as const };
}
