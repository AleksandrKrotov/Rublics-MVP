// Профиль — «Портфель» (макет «13.2»): динамика, структура по направлениям, прочность, крупнейшие позиции.
import { Suspense } from "react";
import Link from "next/link";
import { InstrumentAvatar } from "@/components/market/instrument-avatar";
import { DynamicsCard } from "@/components/profile/dynamics-card";
import { cardTitle, pcard, ProfileHeader, ProfileTabs, StrengthStars, Svg } from "@/components/profile/profile-header";
import { portfolioStrength, profile } from "@/config/economy";
import { sectorIdByName, SECTORS } from "@/content/companies/sectors";
import { formatPct1, plural } from "@/lib/format";
import { conicStops } from "@/lib/portfolio/analytics-math";
import { requireReadyPlayer } from "@/lib/player";
import { getProfileHeader, getProfilePortfolio } from "@/lib/profile/service";
import { BONDS_DIRECTION } from "@/lib/profile/strength";
import { cn } from "@/lib/utils";

const ICON_EYE = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z";
const FALLBACK = ["#a3a3a3", "#c4b5d9", "#000000", "#3b82f6"];

/** Цвет направления: отрасль — цвет сектора из макета «7», облигации — зелёный (макет «13.2»). */
function directionColors(labels: string[]) {
  let i = 0;
  return labels.map((l) => {
    if (l === BONDS_DIRECTION) return "#22c55e";
    const id = sectorIdByName(l);
    return id ? SECTORS[id].bg : FALLBACK[i++ % FALLBACK.length];
  });
}

const pct0 = (share: number) => `${Math.round(share * 100)}%`;

async function PortfolioTab() {
  const user = await requireReadyPlayer();
  const [header, data] = await Promise.all([getProfileHeader(user.id), getProfilePortfolio(user.id)]);

  return (
    <>
      <ProfileHeader data={header} />
      <ProfileTabs active="portfolio" />
      {!data ? (
        <p className="mt-4 text-t2">Портфель не найден.</p>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          <DynamicsCard total={data.total} anyStale={data.anyStale} periods={data.periods} />

          <div className={cn(pcard, "gap-3.5")} data-testid="profile-structure">
            <span className={cardTitle}>Структура</span>
            {data.strength ? (
              <>
                <div className="flex items-center gap-4">
                  {(() => {
                    const colors = directionColors(data.strength.directions.map((d) => d.label));
                    return (
                      <>
                        <span
                          aria-hidden
                          className="relative size-[112px] flex-none rounded-full"
                          style={{ background: `conic-gradient(${conicStops(data.strength.directions.map((d) => d.share), colors).join(", ")})` }}
                        >
                          <span className="absolute inset-[18px] rounded-full bg-white" />
                        </span>
                        <ul className="flex flex-1 flex-col gap-2.5">
                          {data.strength.directions.map((d, i) => (
                            <li key={d.label} className="flex items-center gap-2 text-sm">
                              <i className="block size-2.5 flex-none rounded-[3px]" style={{ background: colors[i] }} />
                              <span className="flex-1">{d.label}</span>
                              <span className="font-semibold">{pct0(d.share)}</span>
                            </li>
                          ))}
                        </ul>
                      </>
                    );
                  })()}
                </div>
                <div className="flex items-center gap-3 rounded-2xl bg-page p-3" data-testid="profile-strength">
                  <StrengthStars stars={data.strength.stars} max={portfolioStrength.maxStars} size={18} />
                  <div className="flex flex-1 flex-col gap-0.5">
                    <span className="text-sm font-bold">
                      Прочность {data.strength.stars} из {portfolioStrength.maxStars}
                    </span>
                    <span className="text-xs leading-[1.35] text-t2">{data.strength.hint ?? "Деньги хорошо разложены по отраслям"}</span>
                  </div>
                </div>
              </>
            ) : (
              <span className="text-sm leading-snug text-t2">
                Пока все рублики свободны. Купи бумаги из разных отраслей — здесь появятся доли и прочность портфеля.
              </span>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="px-1 text-xl font-bold">Позиции</h2>
            <div className="overflow-hidden rounded-[20px] bg-white">
              {data.positions.length === 0 ? (
                <Link href="/market/catalog" className="flex min-h-16 items-center px-4 py-3 text-sm text-t2">
                  Бумаг пока нет — выбери первую в каталоге
                </Link>
              ) : (
                data.positions.slice(0, profile.topPositions).map((p, i) => (
                  <Link
                    key={p.secid}
                    href={`/market/${p.secid}`}
                    className={cn("flex min-h-16 items-center gap-3 px-4 py-3 outline-none hover:bg-page/60 focus-visible:bg-page", i > 0 && "border-t border-line")}
                  >
                    <InstrumentAvatar secid={p.secid} name={p.name} />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[15px] font-semibold">{p.name}</span>
                      <span className="truncate text-[13px] text-t2">
                        {p.secid} · {p.quantity} шт
                      </span>
                    </div>
                    <div className="flex flex-col items-end gap-0.5">
                      <span className="text-[15px] font-semibold">{pct0(p.share)}</span>
                      {p.dayPct != null && (
                        <span className={cn("text-[13px] font-medium", p.dayPct > 0 ? "text-pos" : p.dayPct < 0 ? "text-neg" : "text-t2")}>
                          {formatPct1(p.dayPct)}
                        </span>
                      )}
                    </div>
                  </Link>
                ))
              )}
              {data.positions.length > 0 && (
                <div className="border-t border-line px-4 pt-3 pb-4">
                  <Link href="/market" className="flex h-11 items-center justify-center rounded-2xl bg-page text-[15px] font-semibold">
                    {data.positions.length > profile.topPositions
                      ? `Все ${data.positions.length} ${plural(data.positions.length, ["позиция", "позиции", "позиций"])} в Портфеле`
                      : "Открыть Портфель"}
                  </Link>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-3xl bg-white px-4 py-3.5">
            <Svg d={ICON_EYE} className="size-5 text-t2" />
            <span className="flex-1 text-[13px] leading-snug text-t2">
              Когда появятся друзья, они увидят только доли в процентах. Названия бумаг — только если ты разрешишь.
            </span>
          </div>
        </div>
      )}
    </>
  );
}

export default function ProfilePortfolioPage() {
  return (
    <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-3xl bg-white" />}>
      <PortfolioTab />
    </Suspense>
  );
}
