"use server";

import { z } from "zod";
import { parseInput } from "@/lib/action-input";
import { db } from "@/lib/db";
import { requireReadyPlayer } from "@/lib/player";

const input = z.object({ secid: z.string().min(1).max(20), favorite: z.boolean() });

/** Добавить бумагу в избранное или убрать. Возвращает новое состояние. */
export async function setFavorite(raw: { secid: string; favorite: boolean }) {
  const user = await requireReadyPlayer();
  const parsed = parseInput(input, raw);
  if (!parsed.ok) return parsed;
  const { secid, favorite } = parsed.data;

  const instrument = await db.instrument.findUnique({ where: { secid }, select: { id: true } });
  if (!instrument) return { ok: false as const, error: "Такой бумаги нет." };

  if (favorite) {
    await db.favorite.upsert({
      where: { userId_instrumentId: { userId: user.id, instrumentId: instrument.id } },
      create: { userId: user.id, instrumentId: instrument.id },
      update: {},
    });
  } else {
    await db.favorite.deleteMany({ where: { userId: user.id, instrumentId: instrument.id } });
  }
  return { ok: true as const, favorite };
}
