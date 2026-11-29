"use server";

import { z } from "zod";
import { parseInput } from "@/lib/action-input";
import { recordConsent } from "@/lib/consent";
import { consentNeeds, pendingEntryStep, requirePlayerAnyState } from "@/lib/player";

// Обе галочки на входе обязательны: сервер принимает только true
const input = z.object({ termsAccepted: z.literal(true), personalDataAccepted: z.literal(true) });

/**
 * Галочки со страницы входа: вызывается сразу после входа по коду.
 * Пишет согласие с документами текущей версии (дата, время, версия), если его ещё нет.
 * Возраст спрашивается на /welcome. Возвращает следующий шаг входа (или null — сразу в игру).
 */
export async function acceptLoginConsent(raw: z.input<typeof input>) {
  const { user, profile } = await requirePlayerAnyState();
  const parsed = parseInput(input, raw);
  if (!parsed.ok) return parsed;
  if (consentNeeds(profile).needConsent) await recordConsent(user.id);
  return { ok: true as const, step: await pendingEntryStep(user.id) };
}
