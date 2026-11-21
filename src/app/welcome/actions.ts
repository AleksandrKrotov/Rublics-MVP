"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { auth as authConfig } from "@/config/economy";
import { db } from "@/lib/db";
import { consentNeeds } from "@/lib/player";
import { requireUser } from "@/lib/session";

const input = z.object({ ageConfirmed: z.boolean(), consentAccepted: z.boolean() });

/** Фиксирует возраст (один раз) и согласие текущей версии. */
export async function acceptConsent(raw: z.input<typeof input>) {
  const user = await requireUser();
  const { ageConfirmed, consentAccepted } = input.parse(raw);

  const profile = await db.profile.findUniqueOrThrow({
    where: { userId: user.id },
    select: { ageConfirmedAt: true, consentVersion: true },
  });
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
