"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { parseInput } from "@/lib/action-input";
import { recordConsent } from "@/lib/consent";
import { db } from "@/lib/db";
import { consentNeeds, requirePlayer } from "@/lib/player";

const input = z.object({ ageConfirmed: z.boolean(), termsAccepted: z.boolean(), personalDataAccepted: z.boolean() });

/** Фиксирует возраст (один раз) и согласие с документами текущей версии (журнал ConsentRecord). */
export async function acceptConsent(raw: z.input<typeof input>) {
  const { user, profile } = await requirePlayer();
  const parsed = parseInput(input, raw);
  if (!parsed.ok) return parsed;
  const { ageConfirmed, termsAccepted, personalDataAccepted } = parsed.data;

  const needs = consentNeeds(profile);
  if ((needs.needAge && !ageConfirmed) || (needs.needConsent && !(termsAccepted && personalDataAccepted))) {
    return { ok: false as const, error: "Отметь все пункты, чтобы продолжить." };
  }

  if (needs.needConsent) await recordConsent(user.id);
  if (needs.needAge) await db.profile.update({ where: { userId: user.id }, data: { ageConfirmedAt: new Date() } });
  redirect("/");
}
