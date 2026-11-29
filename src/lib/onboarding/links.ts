import { safeNextPath } from "@/lib/safe-redirect";

/** «Мой маршрут» в настройках профиля. */
export const MY_ROUTE_HREF = "/profile/settings/route";
/** Повторное прохождение опроса из «Мой маршрут». */
export const SURVEY_AGAIN_HREF = "/survey?again=1";

function withParams(path: string, { next, again }: { next?: string | null; again?: boolean }) {
  const qs = new URLSearchParams();
  const safe = safeNextPath(next ?? null);
  if (safe !== "/") qs.set("next", safe);
  if (again) qs.set("again", "1");
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}

/** Экран результата опроса с сохранением ?next= и признака повтора. */
export function surveyResultHref(p: { next?: string | null; again?: boolean }) {
  return withParams("/survey/result", p);
}
