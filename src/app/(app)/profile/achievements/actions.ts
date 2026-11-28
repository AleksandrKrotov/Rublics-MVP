"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { profile } from "@/config/economy";
import { parseInput } from "@/lib/action-input";
import { setShowcaseSlot } from "@/lib/achievements/queries";
import { requireReadyPlayer } from "@/lib/player";

const input = z.object({
  code: z.string().regex(/^[a-z0-9_]{1,40}$/),
  slot: z.number().int().min(1).max(profile.showcaseSlots).nullable(),
});

/** Витрина профиля: поставить полученное достижение в слот или убрать. */
export async function updateShowcase(raw: { code: string; slot: number | null }) {
  const user = await requireReadyPlayer();
  const parsed = parseInput(input, raw);
  if (!parsed.ok) return parsed;
  const result = await setShowcaseSlot(user.id, parsed.data.code, parsed.data.slot);
  if (result.ok) {
    revalidatePath("/profile");
    revalidatePath("/profile/achievements");
  }
  return result;
}
