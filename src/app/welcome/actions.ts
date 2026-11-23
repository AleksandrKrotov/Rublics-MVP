"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { auth as authConfig } from "@/config/economy";
import { parseInput } from "@/lib/action-input";
import { db } from "@/lib/db";
import { consentNeeds, requirePlayer } from "@/lib/player";

const input = z.object({ ageConfirmed: z.boolean(), consentAccepted: z.boolean() });

/** Фиксирует возраст (один раз) и согласие текущей версии. */
export async function acceptConsent(raw: z.input<typeof input>) {
  const { user, profile } = await requirePlayer();
  const parsed = parseInput(input, raw);
  if (!parsed.ok) return parsed;
  const { ageConfirmed, consentAccepted } = parsed.data;

  const needs = consentNeeds(profile);
  if ((needs.needAge && !ageConfirmed) || (needs.needConsent && !consentAccepted)) {
    return { ok: false as const, error: "Отметь все пункты, чтобы продолжить." };
  }

  const now = new Date();
  await db.profile.update({
    where: { userId: user.id },
    data: {
      ...(needs.needAge && { ageConfirmedAt: now }),
      ...(needs.needConsent && { consentAcceptedAt: now, consentVersion: authConfig.consentVersion }),
    },
  });
  redirect("/");
}
