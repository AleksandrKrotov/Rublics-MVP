import { db } from "@/lib/db";
import { readyPlayerOrResponse } from "@/lib/player";
import { getPlayerAppearance } from "@/lib/wardrobe/service";

/** Образ и надетое игрока — для облачка помощника (CompanionHost). Только свои. */
export async function GET() {
  const { user, response } = await readyPlayerOrResponse();
  if (response) return response;
  return Response.json(await getPlayerAppearance(db, user.id), { headers: { "Cache-Control": "private, no-store" } });
}
