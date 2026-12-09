// Профиль — «Обзор» (макет «13»), у нового игрока — подсказки вместо пустых блоков (макет «15.5»).
import { Suspense } from "react";
import Link from "next/link";
import { IconChevronRight, IconLearn } from "@/components/icons";
import { ProfileEventsCard, ProfileStatsCard } from "@/components/profile/overview-cards";
import { TileFace, tileBorder, tileClass } from "@/components/achievements/tile";
import { cardTitle, pcard, ProfileHeader, ProfileTabs, StrengthStars, Svg } from "@/components/profile/profile-header";
import { portfolioStrength } from "@/config/economy";
import { getAchievements, showcaseOf } from "@/lib/achievements/queries";
import { plural } from "@/lib/format";
import { requireReadyPlayer } from "@/lib/player";
import { getProfileOverview } from "@/lib/profile/service";
import { SignOutButton } from "./sign-out-button";
import { isDemoMode } from "@/lib/demo/guard";

function StartRow({ href, title, sub, divider }: { href: string; title: string; sub: string; divider?: boolean }) {
  return (
    <Link href={href} className={`flex min-h-[68px] items-center gap-3 px-4 py-3 outline-none hover:bg-page/60 focus-visible:bg-page ${divider ? "border-t border-line" : ""}`}>
      <span className="flex size-10 flex-none items-center justify-center rounded-full bg-violet-soft text-violet">
        <IconLearn size={22} />
      </span>
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-semibold">{title}</span>
        <span className="text-[13px] text-t2">{sub}</span>
      </span>
      <IconChevronRight className="text-t2" />
    </Link>
  );
}

async function Overview() {
  const user = await requireReadyPlayer();
  const [data, achievements] = await Promise.all([getProfileOverview(user.id), getAchievements(user.id)]);
  const { stats, strength, events, nextStep } = data;
  const showcase = showcaseOf(achievements);
  const filled = showcase.filter(Boolean).length;
  const gotAny = achievements.some((a) => a.unlockedAt);

  // «С чего начать» — только то, чего игрок ещё не сделал
  const start = [
    stats.lessonsDone === 0 || nextStep
      ? {
          href: nextStep?.href ?? "/learn",
          title: stats.lessonsDone === 0 ? "Пройди первый урок" : "Продолжи обучение",
          sub: nextStep ? `Дальше: ${nextStep.title}` : "Получишь XP и откроешь новые шаги",
        }
      : null,
    stats.trades === 0 ? { href: "/market/catalog", title: "Сделай первую покупку", sub: "Выбери любую бумагу из каталога" } : null,
  ].filter((x) => x != null);
  const isNew = stats.lessonsDone === 0 || stats.trades === 0;

  return (
    <>
      <ProfileHeader data={data.header} />
      <ProfileTabs active="overview" />
      <div className="mt-4 flex flex-col gap-4">
        {/* Витрина: до трёх полученных достижений, игрок выбирает их в карточке достижения */}
        <div className={pcard} data-testid="profile-showcase">
          <div className="flex items-center justify-between gap-2">
            <span className={cardTitle}>Витрина</span>
            <span className="text-[13px] text-t2">
              {filled} из {showcase.length} {plural(showcase.length, ["слота", "слотов", "слотов"])}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {showcase.map((a, i) =>
              a ? (
                <Link
                  key={a.code}
                  href={`/profile/achievements?a=${a.code}`}
                  className={tileClass}
                  style={tileBorder(a)}
                  data-testid={`showcase-slot-${i + 1}`}
                  aria-label={`Слот ${i + 1}: ${a.title}`}
                >
                  <TileFace a={a} />
                </Link>
              ) : (
                <Link
                  key={`empty-${i}`}
                  href="/profile/achievements"
                  data-testid={`showcase-slot-${i + 1}`}
                  className="flex min-h-[132px] flex-col items-center justify-center gap-2.5 rounded-[20px] border-[1.5px] border-dashed border-[#d4d4cf] text-t2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex size-11 items-center justify-center rounded-full bg-page">
                    <Svg d="M12 5v14M5 12h14" className="size-[22px]" />
                  </span>
                  <span className="text-xs font-semibold">Добавить</span>
                </Link>
              ),
            )}
          </div>
          {filled === 0 && (
            <span className="text-[13px] leading-snug text-t2">
              {gotAny ? "Открой полученное достижение и поставь его в витрину — её видно в профиле." : "Получи первое достижение — и поставь его сюда."}
            </span>
          )}
        </div>

        <ProfileStatsCard stats={stats} />

        {strength ? (
          <Link href="/profile/portfolio" className={`${pcard} outline-none focus-visible:ring-2 focus-visible:ring-ring`} data-testid="profile-strength">
            <span className="flex items-center justify-between gap-2">
              <span className={cardTitle}>Прочность портфеля</span>
              <IconChevronRight className="text-t2" />
            </span>
            <span className="flex items-center gap-3">
              <StrengthStars stars={strength.stars} max={portfolioStrength.maxStars} />
              <span className="text-[22px] font-bold">
                {strength.stars} из {portfolioStrength.maxStars}
              </span>
            </span>
            <span className="text-sm leading-[1.45] text-t2">{strength.summary}</span>
          </Link>
        ) : (
          <Link href="/market/catalog" className={`${pcard} outline-none focus-visible:ring-2 focus-visible:ring-ring`} data-testid="profile-strength">
            <span className="flex items-center justify-between gap-2">
              <span className={cardTitle}>Прочность портфеля</span>
              <IconChevronRight className="text-t2" />
            </span>
            <StrengthStars stars={0} max={portfolioStrength.maxStars} />
            <span className="text-sm leading-[1.45] text-t2">
              Купи первые бумаги — и здесь появится оценка: чем больше разных отраслей и чем меньше доля самой крупной, тем прочнее портфель.
            </span>
          </Link>
        )}

        {isNew && start.length > 0 && (
          <div className="flex flex-col gap-2" data-testid="profile-start">
            <h2 className="px-1 text-xl font-bold">С чего начать</h2>
            <div className="overflow-hidden rounded-[20px] bg-white">
              {start.map((s, i) => (
                <StartRow key={s.title} {...s} divider={i > 0} />
              ))}
            </div>
          </div>
        )}

        <ProfileEventsCard events={events} empty="Здесь появятся пройденные уроки, сданные тесты, новые уровни и сделки." />

        {/* Демо-стенд: выхода нет — «Начать заново» в плашке сверху */}
        {!isDemoMode() && <SignOutButton />}
      </div>
    </>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-3xl bg-white" />}>
      <Overview />
    </Suspense>
  );
}
