// Общее для вкладок профиля другого игрока (макеты «14»–«14.3»): поиск по нику, свой ник, «Профиль недоступен».
import { notFound, redirect } from "next/navigation";
import { Svg } from "@/components/profile/profile-header";
import { playerHref } from "@/components/player-link";
import { requireReadyPlayer } from "@/lib/player";
import { findPlayerByNickname } from "@/lib/profile/public";

const ICON_LOCK = "M6 11h12v9H6zM8 11V8a4 4 0 018 0v3";

/**
 * Игрок для вкладки: смотрящий — только из сессии (requireReadyPlayer).
 * Нет такого ника — 404; свой ник — та же вкладка своего профиля.
 */
export async function resolvePlayer(params: Promise<{ nickname: string }>, tabPath: "" | "/achievements" | "/portfolio" | "/learning") {
  const [viewer, { nickname }] = await Promise.all([requireReadyPlayer(), params]);
  const found = await findPlayerByNickname(nickname, viewer.id);
  if (found.state === "missing") notFound();
  if (found.state === "self") redirect(`/profile${tabPath}`);
  return found.state === "ok" ? { ...found, base: playerHref(found.nickname) } : found;
}

/** Игрок ждёт удаления аккаунта или кто-то из двоих заблокировал другого (макет «16»: «Профиль удалён»). */
export function PlayerUnavailable() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center" data-testid="player-unavailable">
      <span className="flex size-16 items-center justify-center rounded-full bg-white text-t2">
        <Svg d={ICON_LOCK} className="size-7" />
      </span>
      <h1 className="text-[22px] font-bold">Профиль недоступен</h1>
      <p className="text-sm leading-snug text-t2">Профиль и достижения этого игрока сейчас не видны.</p>
    </div>
  );
}

/** Подпись внизу вкладки: что видно и что нет. */
export function PrivacyNote({ children }: { children: React.ReactNode }) {
  const ICON_EYE = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z";
  return (
    <div className="flex items-center gap-3 rounded-3xl bg-white px-4 py-3.5">
      <Svg d={ICON_EYE} className="size-5 flex-none text-t2" />
      <span className="flex-1 text-[13px] leading-snug text-t2">{children}</span>
    </div>
  );
}
