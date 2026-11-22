"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

/** Добавить бумагу в избранное или убрать. Возвращает новое состояние. */
export async function setFavorite(raw: { secid: string; favorite: boolean }) {
  const user = await requireUser();
  const { secid, favorite } = z.object({ secid: z.string().min(1).max(20), favorite: z.boolean() }).parse(raw);

  const instrument = await db.instrument.findUnique({ where: { secid }, select: { id: true } });
  if (!instrument) return { ok: false as const };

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
