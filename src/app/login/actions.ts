"use server";

import { z } from "zod";
import { parseInput } from "@/lib/action-input";
import { recordConsent } from "@/lib/consent";
import { consentNeeds, pendingEntryStep, requirePlayerAnyState } from "@/lib/player";

// Три галочки на входе обязательны: сервер принимает только true
const input = z.object({
  termsAccepted: z.literal(true),
  personalDataAccepted: z.literal(true),
  ageConfirmed: z.literal(true),
});

/**
 * Галочки со страницы входа: вызывается сразу после входа по коду.
 * Пишет согласие с документами текущей версии (дата, время, версия) и отметку «мне исполнилось 14 лет»
 * (ageConfirmedAt — то же время, одной транзакцией), если их ещё нет.
 * Возвращает следующий шаг входа (или null — сразу в игру).
 */
export async function acceptLoginConsent(raw: z.input<typeof input>) {
  const { user, profile } = await requirePlayerAnyState();
  const parsed = parseInput(input, raw);
  if (!parsed.ok) return parsed;
  const needs = consentNeeds(profile);
  if (needs.any) await recordConsent(user.id, { consent: needs.needConsent, age: needs.needAge });
  return { ok: true as const, step: await pendingEntryStep(user.id) };
}
