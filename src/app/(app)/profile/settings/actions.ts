"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { parseInput } from "@/lib/action-input";
import { cancelAccountDeletion, requestAccountDeletion } from "@/lib/account/deletion";
import { db } from "@/lib/db";
import { isDemoMode } from "@/lib/demo/guard";
import { nicknameInput } from "@/lib/nickname/input";
import { changeNickname } from "@/lib/nickname/service";
import { pendingEntryStep, requirePlayerAnyState, requireReadyPlayer } from "@/lib/player";

/** Смена ника (макет «15.1»): правила и «раз в N дней» — changeNickname. */
export async function saveNickname(raw: string) {
  const user = await requireReadyPlayer();
  const parsed = parseInput(nicknameInput, raw);
  if (!parsed.ok) return parsed;
  const res = await changeNickname(db, user.id, parsed.data);
  if (!res.ok) return res;
  redirect("/profile/settings");
}

/** Удаление аккаунта (макет «15.2»): запрос, затем экран с датой и «Отменить удаление». */
export async function deleteAccount(raw: { confirm: true }) {
  const user = await requireReadyPlayer();
  const parsed = parseInput(z.object({ confirm: z.literal(true) }).strict(), raw);
  if (!parsed.ok) return parsed;
  if (isDemoMode()) return { ok: false as const, error: "В демо-версии аккаунт удаляется сам через сутки." };
  await requestAccountDeletion(db, user.id);
  redirect("/account-deletion");
}

/** Отмена удаления — с экрана /account-deletion. Дальше — следующий шаг входа или Главная. */
export async function undoAccountDeletion() {
  const { user } = await requirePlayerAnyState();
  await cancelAccountDeletion(db, user.id);
  redirect((await pendingEntryStep(user.id)) ?? "/");
}
