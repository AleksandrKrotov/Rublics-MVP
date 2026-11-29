import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { playerExists } from "@/lib/profile/player-lookup";

/** /players/<ник>[/вкладка] — ник из адреса. */
const PLAYER_PATH = /^\/players\/([^/]+)(?:\/(?:achievements|portfolio|learning))?\/?$/;

/**
 * Быстрая проверка по наличию cookie сессии: без входа — на /login (Главная — на слайды /start).
 * Это только оптимистичная проверка; серверный код проверяет сессию сам.
 */
export async function proxy(request: NextRequest) {
  // Редиректим только переходы по страницам; POST server actions не трогаем
  if (request.method !== "GET" && request.method !== "HEAD") return NextResponse.next();

  const hasSession = Boolean(getSessionCookie(request));
  const { pathname, search } = request.nextUrl;
  const isLogin = pathname === "/login";
  // Слайды до входа (макеты «00»–«00.3») — только без сессии
  const isStart = pathname === "/start";
  // Документы (/legal/*) открываются со страницы входа — без сессии
  const isPublic = pathname.startsWith("/legal/");

  if (!hasSession && pathname === "/") {
    return NextResponse.redirect(new URL("/start", request.url));
  }
  if (!hasSession && !isLogin && !isStart && !isPublic) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  if (hasSession && (isLogin || isStart)) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  // Профиль игрока: страница стримится (Cache Components), поэтому настоящий 404 — только здесь, до рендера.
  // Это не защита: что видно и кому — решает страница (requireReadyPlayer, findPlayerByNickname).
  const player = PLAYER_PATH.exec(pathname);
  if (hasSession && player && !(await playerExists(player[1]))) {
    return NextResponse.rewrite(new URL("/players-not-found", request.url), { status: 404 });
  }
  return NextResponse.next();
}

export const config = {
  // Всё, кроме API, статики Next и файлов с расширением
  matcher: ["/((?!api|_next/static|_next/image|.*\\..*).*)"],
};
