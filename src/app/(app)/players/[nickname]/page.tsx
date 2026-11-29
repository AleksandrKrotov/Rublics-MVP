// Профиль другого игрока — «Обзор» (макет «14»): шапка, витрина, статистика, прочность, события.
// Без монет, XP, сумм, прибыли и убытков; кнопки «Пожаловаться» пока нет.
import { TileFace, tileBorder, tileClass } from "@/components/achievements/tile";
import { ProfileEventsCard, ProfileStatsCard } from "@/components/profile/overview-cards";
import { cardTitle, pcard, ProfileHeader, ProfileTabs, StrengthStars } from "@/components/profile/profile-header";
import { portfolioStrength } from "@/config/economy";
import { plural } from "@/lib/format";
import { getPublicOverview } from "@/lib/profile/public";
import { PlayerUnavailable, PrivacyNote, resolvePlayer } from "./shared";

export default async function PlayerOverviewPage({ params }: PageProps<"/players/[nickname]">) {
  const player = await resolvePlayer(params, "");
  if (player.state !== "ok") return <PlayerUnavailable />;
  const data = await getPublicOverview(player.userId, player.demo);

  return (
    <>
      <ProfileHeader data={data.header} publicView />
      <ProfileTabs active="overview" base={player.base} />
      <div className="mt-4 flex flex-col gap-4" data-testid="player-overview">
        <div className={pcard} data-testid="profile-showcase">
          <span className={cardTitle}>Витрина</span>
          {data.showcase.length > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {data.showcase.map((a) => (
                <div key={a.code} className={tileClass} style={tileBorder(a)}>
                  <TileFace a={a} />
                </div>
              ))}
            </div>
          ) : (
            <span className="text-[13px] leading-snug text-t2">
              {data.achievementsCount > 0
                ? `Витрина пока пустая. Получено ${data.achievementsCount} ${plural(data.achievementsCount, ["достижение", "достижения", "достижений"])} — они во вкладке «Достижения».`
                : "Достижений пока нет."}
            </span>
          )}
        </div>

        <ProfileStatsCard stats={data.stats} />

        <div className={pcard} data-testid="profile-strength">
          <span className={cardTitle}>Прочность портфеля</span>
          <span className="flex items-center gap-3">
            <StrengthStars stars={data.strength?.stars ?? 0} max={portfolioStrength.maxStars} />
            {data.strength && (
              <span className="text-[22px] font-bold">
                {data.strength.stars} из {portfolioStrength.maxStars}
              </span>
            )}
          </span>
          <span className="text-sm leading-[1.45] text-t2">
            {data.strength
              ? `${data.strength.directions} ${plural(data.strength.directions, ["направление", "направления", "направлений"])} в портфеле`
              : "Бумаг в портфеле пока нет."}
          </span>
        </div>

        <ProfileEventsCard events={data.events} empty="Событий пока нет." />

        <PrivacyNote>Что показывать, решает игрок. Убытки и точные суммы здесь не видны.</PrivacyNote>
      </div>
    </>
  );
}
