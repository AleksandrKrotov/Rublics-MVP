"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseInput } from "@/lib/action-input";
import { db } from "@/lib/db";
import { requireReadyPlayer } from "@/lib/player";
import { dismissDisplaced } from "@/lib/wardrobe/housing";
import { buyItem, clearGoal, equipItem, refundItem, setGoal, unequipItem } from "@/lib/wardrobe/service";

const input = z.object({
  action: z.enum(["buy", "refund", "equip", "unequip", "goal", "clearGoal", "dismissDisplaced"]),
  code: z.string().regex(/^[a-z0-9_]{1,40}$/).optional(),
});

/** Гардероб: покупка, возврат, надеть/снять, копилка-цель. Игрок — только из сессии, расчёт — на сервере. */
export async function wardrobeAction(raw: { action: string; code?: string }) {
  const user = await requireReadyPlayer();
  const parsed = parseInput(input, raw);
  if (!parsed.ok) return parsed;
  const { action, code = "" } = parsed.data;
  const result = await (async () => {
    switch (action) {
      case "buy":
        return buyItem(db, user.id, code);
      case "refund":
        return refundItem(db, user.id, code);
      case "equip":
        return equipItem(db, user.id, code);
      case "unequip":
        return unequipItem(db, user.id, code);
      case "goal":
        return setGoal(db, user.id, code);
      case "clearGoal":
        return clearGoal(db, user.id);
      case "dismissDisplaced":
        await dismissDisplaced(db, user.id);
        return { ok: true as const };
    }
  })();
  revalidatePath("/profile", "layout");
  return result;
}
