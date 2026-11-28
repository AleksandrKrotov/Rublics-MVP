const BASE = "http://local.invalid";

/**
 * Куда вернуться после входа: только внутренние пути этого сайта.
 * Браузер считает «\» за «/» и вырезает табуляции и переводы строк, поэтому
 * «/\evil.com» превращается в «//evil.com» — такие и любые неоднозначные значения отбрасываем,
 * а итог проверяем разбором URL: адрес должен остаться на нашем сайте.
 */
export function safeNextPath(next: string | null): string {
  if (!next) return "/";
  if (/[\\\s\u0000-\u001f\u007f]/.test(next)) return "/";
  if (!next.startsWith("/") || next.startsWith("//")) return "/";
  try {
    const url = new URL(next, BASE);
    if (url.origin !== BASE) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}

/**
 * Раскодировать сегмент адреса, не падая на «%» (Next.js часто уже раскодировал параметр:
 * повторный decodeURIComponent("%") бросает URIError → ошибка сервера).
 */
export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Шаг входа (/welcome, /onboarding) с сохранением ссылки, которую игрок открыл до входа:
 * после шага он вернётся на неё. Главная — без параметра.
 */
export function stepWithNext(step: string, next: string | null | undefined): string {
  const safe = safeNextPath(next ?? null);
  return safe === "/" ? step : `${step}?next=${encodeURIComponent(safe)}`;
}
