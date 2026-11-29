"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { parseInput } from "@/lib/action-input";
import { recordConsent } from "@/lib/consent";
import { consentNeeds, pendingEntryStep, requirePlayer } from "@/lib/player";
import { safeNextPath, stepWithNext } from "@/lib/safe-redirect";

const input = z.object({
  ageConfirmed: z.boolean(),
  termsAccepted: z.boolean(),
  personalDataAccepted: z.boolean(),
  // Ссылка, открытая до входа: после шагов входа вернёмся на неё
  next: z.string().max(2048).nullish(),
});

/**
 * Запасной шаг: согласие с документами новой версии (сменилась auth.consentVersion) или
 * отметки, которые не записались после входа. Возраст — только у тех, у кого его нет
 * (игроки до галочки 14+ на входе); новый игрок отмечает его на экране входа.
 */
export async function acceptConsent(raw: z.input<typeof input>) {
  const { user, profile } = await requirePlayer();
  const parsed = parseInput(input, raw);
  if (!parsed.ok) return parsed;
  const { ageConfirmed, termsAccepted, personalDataAccepted, next } =
    parsed.data;

  const needs = consentNeeds(profile);
  if (
    (needs.needAge && !ageConfirmed) ||
    (needs.needConsent && !(termsAccepted && personalDataAccepted))
  ) {
    return {
      ok: false as const,
      error: "Отметь все пункты, чтобы продолжить.",
    };
  }

  await recordConsent(user.id, { consent: needs.needConsent, age: needs.needAge });
  const step = await pendingEntryStep(user.id);
  redirect(step ? stepWithNext(step, next) : safeNextPath(next ?? null));
}
