import { levels } from "@/config/economy";
import { housingOf } from "@/content/housing";
import { db } from "@/lib/db";
import { playerHandler } from "@/lib/player-api";
import { readyPlayerOrResponse } from "@/lib/player";
import { acknowledgeMove, syncHousing } from "@/lib/wardrobe/housing";

/**
 * Окно «Новый уровень: новое жильё» (макет «15.4»): переезд, который игрок ещё не видел, или null.
 * Расчёт стадии идемпотентен (syncHousing): уровень вырос — переезд записывается один раз.
 */
export async function GET() {
  const { user, response } = await readyPlayerOrResponse();
  if (response) return response;
  const h = await syncHousing(db, user.id);
  const move =
    h.movedFrom != null
      ? {
          level: h.level,
          title: levels.titles[h.level - 1],
          from: { stage: h.movedFrom, name: housingOf(h.movedFrom).name },
          to: { stage: h.stage, name: housingOf(h.stage).name },
          displaced: h.displaced.length,
        }
      : null;
  return Response.json({ move }, { headers: { "Cache-Control": "private, no-store" } });
}

/** Окно закрыто («Посмотреть дом» или «Позже») — больше не показываем. */
export async function POST(request: Request) {
  return playerHandler(request, null, async (userId) => {
    await acknowledgeMove(db, userId);
    return { ok: true };
  });
}
