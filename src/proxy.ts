import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Быстрая проверка по наличию cookie сессии: без входа — на /login.
 * Это только оптимистичная проверка; серверный код проверяет сессию сам.
 */
export function proxy(request: NextRequest) {
  // Редиректим только переходы по страницам; POST server actions не трогаем
  if (request.method !== "GET" && request.method !== "HEAD") return NextResponse.next();

  const hasSession = Boolean(getSessionCookie(request));
  const { pathname, search } = request.nextUrl;
  const isLogin = pathname === "/login";
  // Документы (/legal/*) открываются со страницы входа — без сессии
  const isPublic = pathname.startsWith("/legal/");

  if (!hasSession && !isLogin && !isPublic) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  if (hasSession && isLogin) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Всё, кроме API, статики Next и файлов с расширением
  matcher: ["/((?!api|_next/static|_next/image|.*\\..*).*)"],
};
