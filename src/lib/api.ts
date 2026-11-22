import "server-only";

/**
 * Защита POST-запросов к нашему API от вызова с чужих сайтов:
 * браузер всегда шлёт Origin, и он должен совпадать с нашим хостом.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function jsonError(status: number, code: string, message: string, details?: object) {
  return Response.json({ error: { code, message, ...(details && { details }) } }, { status });
}
