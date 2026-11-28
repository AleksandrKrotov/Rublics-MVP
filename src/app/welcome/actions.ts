"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { parseInput } from "@/lib/action-input";
import { recordConsent } from "@/lib/consent";
import { db } from "@/lib/db";
import { consentNeeds, pendingEntryStep, requirePlayer } from "@/lib/player";
import { safeNextPath, stepWithNext } from "@/lib/safe-redirect";

const input = z.object({
  ageConfirmed: z.boolean(),
  termsAccepted: z.boolean(),
  personalDataAccepted: z.boolean(),
  // Ссылка, открытая до входа: после шагов входа вернёмся на неё
  next: z.string().max(2048).nullish(),
});

/** Фиксирует возраст (один раз) и согласие с документами текущей версии (журнал ConsentRecord). */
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

  if (needs.needConsent) await recordConsent(user.id);
  if (needs.needAge)
    await db.profile.update({
      where: { userId: user.id },
      data: { ageConfirmedAt: new Date() },
    });
  const step = await pendingEntryStep(user.id);
  redirect(step ? stepWithNext(step, next) : safeNextPath(next ?? null));
}
