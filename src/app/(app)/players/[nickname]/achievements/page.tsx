// Профиль другого игрока — «Достижения» (макет «14.1»): только полученные, закрытые и скрытые не видны.
import { TileFace, tileBorder, tileClass } from "@/components/achievements/tile";
import { ProfileHeader, ProfileTabs } from "@/components/profile/profile-header";
import { getPublicAchievements, getPublicHeader } from "@/lib/profile/public";
import { PlayerUnavailable, PrivacyNote, resolvePlayer } from "../shared";

export default async function PlayerAchievementsPage({ params }: PageProps<"/players/[nickname]/achievements">) {
  const player = await resolvePlayer(params, "/achievements");
  if (player.state !== "ok") return <PlayerUnavailable />;
  const [header, items] = await Promise.all([getPublicHeader(player.userId, player.demo), getPublicAchievements(player.userId)]);

  return (
    <>
      <ProfileHeader data={header} publicView />
      <ProfileTabs active="achievements" base={player.base} />
      <div className="mt-4 flex flex-col gap-4">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-xl font-bold">Достижения</h2>
          <span className="text-[13px] text-t2" data-testid="player-achievements-count">
            получено {items.length}
          </span>
        </div>
        {items.length > 0 ? (
          <div className="grid grid-cols-3 gap-2" data-testid="player-achievements">
            {items.map((a) => (
              <div key={a.code} className={tileClass} style={tileBorder(a)} title={a.description}>
                <TileFace a={a} />
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-3xl bg-white px-4 py-4 text-sm text-t2">Достижений пока нет.</p>
        )}
        <PrivacyNote>Показаны только полученные достижения. Закрытые и скрытые не видны.</PrivacyNote>
      </div>
    </>
  );
}
