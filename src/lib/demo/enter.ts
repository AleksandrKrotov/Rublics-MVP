import "server-only";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { demoLimiter } from "@/lib/demo/limiter";
import { createDemoPlayer } from "@/lib/demo/seed-player";
import { createDemoSession } from "@/lib/demo/session";
import { clientIpFromHeaders } from "@/lib/otp-send-limit";

/** Переход по относительному адресу: за Caddy внутренний адрес контейнера наружу не попадает. */
export function seeOther(location: string) {
  return new NextResponse(null, { status: 303, headers: { Location: location, "Cache-Control": "no-store" } });
}

/**
 * Новый демо-игрок и его сессия (cookie как у Better Auth), затем переход на `next`.
 * Лимит — demo.playersPerIpPerHour на IP и demo.playersPerHour всего; превышен — экран /demo/busy.
 * Возвращает и id игрока — «Начать заново» удаляет прежнего только после успеха.
 */
export async function enterDemo(request: Request, next: string) {
  const limit = demoLimiter.take(clientIpFromHeaders(request.headers));
  if (!limit.ok) return { response: seeOther(`/demo/busy?retry=${limit.retryAfterSeconds}`), userId: null };
  const player = await createDemoPlayer(db);
  const cookie = await createDemoSession(db, player.userId);
  const response = seeOther(next);
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return { response, userId: player.userId };
}
