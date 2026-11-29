// Профиль другого игрока — «Портфель» (макет «14.2»): только доли в процентах по направлениям и бумагам.
// Без стоимости, сумм, динамики, прибыли и убытков; названия бумаг — только если игрок их открыл (настройки пока нет).
import { DirectionsDonut, pct0 } from "@/components/profile/directions-donut";
import { cardTitle, pcard, ProfileHeader, ProfileTabs, StrengthStars } from "@/components/profile/profile-header";
import { portfolioStrength } from "@/config/economy";
import { plural } from "@/lib/format";
import { getPublicHeader, getPublicPortfolio } from "@/lib/profile/public";
import { cn } from "@/lib/utils";
import { PlayerUnavailable, PrivacyNote, resolvePlayer } from "../shared";

export default async function PlayerPortfolioPage({ params }: PageProps<"/players/[nickname]/portfolio">) {
  const player = await resolvePlayer(params, "/portfolio");
  if (player.state !== "ok") return <PlayerUnavailable />;
  const [header, data] = await Promise.all([getPublicHeader(player.userId, player.demo), getPublicPortfolio(player.userId)]);

  return (
    <>
      <ProfileHeader data={header} publicView />
      <ProfileTabs active="portfolio" base={player.base} />
      <div className="mt-4 flex flex-col gap-4" data-testid="player-portfolio">
        <div className={cn(pcard, "gap-3.5")} data-testid="profile-structure">
          <span className={cardTitle}>Структура</span>
          {data.directions.length > 0 ? (
            <>
              <DirectionsDonut directions={data.directions} />
              <div className="flex items-center gap-3 rounded-2xl bg-page p-3">
                <span className="text-[22px] font-bold">{data.count}</span>
                <span className="flex-1 text-sm text-t2">{plural(data.count, ["бумага", "бумаги", "бумаг"])} в портфеле</span>
                {data.strength && <StrengthStars stars={data.strength.stars} max={portfolioStrength.maxStars} size={16} />}
              </div>
            </>
          ) : (
            <span className="text-sm leading-snug text-t2">Бумаг в портфеле пока нет.</span>
          )}
        </div>

        {data.top.length > 0 && (
          <div className="flex flex-col gap-2">
            <h2 className="px-1 text-xl font-bold">Крупнейшие доли</h2>
            <div className="overflow-hidden rounded-[20px] bg-white" data-testid="player-top">
              {data.top.map((p, i) => (
                <div key={p.key} className={cn("flex min-h-14 items-center gap-3 px-4 py-3", i > 0 && "border-t border-line")}>
                  <span className="flex size-9 flex-none items-center justify-center rounded-full bg-page text-sm font-bold text-t2">{i + 1}</span>
                  <span className="flex-1 text-[15px] font-semibold">{p.label}</span>
                  <span className="text-[15px] font-semibold">{pct0(p.share)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <PrivacyNote>
          {data.namesHidden ? "Игрок не открыл названия бумаг. Видны только доли в процентах." : "Видны только доли в процентах — без сумм и результата."}
        </PrivacyNote>
      </div>
    </>
  );
}
