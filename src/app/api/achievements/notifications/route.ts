import { z } from "zod";
import { db } from "@/lib/db";
import { playerHandler } from "@/lib/player-api";
import { readyPlayerOrResponse } from "@/lib/player";
import type { AchievementNotice } from "@/lib/achievements/service";

/** Новые достижения для тоста «Новая ачивка»: непрочитанные уведомления игрока (старые — первыми). */
export async function GET() {
  const { user, response } = await readyPlayerOrResponse();
  if (response) return response;
  const rows = await db.notification.findMany({
    where: { userId: user.id, type: "ACHIEVEMENT", readAt: null },
    orderBy: { createdAt: "asc" },
    take: 5,
    select: { id: true, payload: true },
  });
  const items = rows.map((r) => {
    const p = r.payload as Partial<AchievementNotice>;
    return { id: r.id, code: String(p.code ?? ""), title: String(p.title ?? ""), coins: Number(p.coins ?? 0), xp: Number(p.xp ?? 0) };
  });
  return Response.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
}

const seenInput = z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(20) });

/** Тост показан — уведомления прочитаны (только свои). */
export async function POST(request: Request) {
  return playerHandler(request, seenInput, async (userId, { ids }) => {
    const { count } = await db.notification.updateMany({
      where: { userId, id: { in: ids }, type: "ACHIEVEMENT", readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true, count };
  });
}
