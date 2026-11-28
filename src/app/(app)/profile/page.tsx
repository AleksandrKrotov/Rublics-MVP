// Профиль — «Обзор» (макет «13»), у нового игрока — подсказки вместо пустых блоков (макет «15.5»).
import { Suspense } from "react";
import Link from "next/link";
import { IconBuy, IconCheck, IconChevronRight, IconFlame, IconLearn, IconMedal, IconSell, IconStar, IconTrophy } from "@/components/icons";
import { TileFace, tileBorder, tileClass } from "@/components/achievements/tile";
import { cardTitle, pcard, ProfileHeader, ProfileTabs, StrengthStars, Svg } from "@/components/profile/profile-header";
import { portfolioStrength } from "@/config/economy";
import { getAchievements, showcaseOf } from "@/lib/achievements/queries";
import { plural } from "@/lib/format";
import { requireReadyPlayer } from "@/lib/player";
import { getProfileOverview, type ProfileEvent } from "@/lib/profile/service";
import { SignOutButton } from "./sign-out-button";

const ICON_BOOK = "M4 5a2 2 0 012-2h12v16H6a2 2 0 00-2 2zM4 19V5M8 7h6";
const ICON_TARGET = "M12 3a9 9 0 100 18 9 9 0 000-18zM12 7a5 5 0 100 10 5 5 0 000-10zM12 11a1 1 0 100 2 1 1 0 000-2z";
const ICON_TRADE = "M7 7h13l-3-3M17 17H4l3 3";
const ICON_EXAM = "M7 3h8l4 4v14H7zM15 3v4h4M10 13l2 2 4-4";

function shortDate(d: Date) {
  return new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "short" }).format(d);
}

function EventIcon({ kind }: { kind: ProfileEvent["kind"] }) {
  const map = {
    lesson: { cls: "bg-page text-ink", icon: <IconLearn size={20} /> },
    test: { cls: "bg-[#dcfce7] text-pos", icon: <IconCheck size={20} /> },
    quest: { cls: "bg-page text-ink", icon: <IconStar size={20} /> },
    exam: { cls: "bg-[#fff1b8] text-[#7a5b00]", icon: <IconMedal size={20} /> },
    level: { cls: "bg-violet-soft text-violet", icon: <IconTrophy size={20} /> },
    buy: { cls: "bg-page text-ink", icon: <IconBuy size={20} /> },
    sell: { cls: "bg-page text-ink", icon: <IconSell size={20} /> },
  }[kind];
  return <span className={`flex size-9 flex-none items-center justify-center rounded-full ${map.cls}`}>{map.icon}</span>;
}

function StatTile({ value, label, color, icon }: { value: string; label: string; color: string; icon: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-page p-3">
      <span className="flex size-8 items-center justify-center rounded-full bg-white" style={{ color }}>
        {icon}
      </span>
      <span className="text-[22px] leading-[1.1] font-bold">{value}</span>
      <span className="text-xs text-t2">{label}</span>
    </div>
  );
}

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

        <div className={pcard} data-testid="profile-stats">
          <span className={cardTitle}>Статистика</span>
          <div className="grid grid-cols-2 gap-2">
            <StatTile
              value={String(stats.lessonsDone)}
              label={plural(stats.lessonsDone, ["урок пройден", "урока пройдено", "уроков пройдено"])}
              color="#522c80"
              icon={<Svg d={ICON_BOOK} className="size-[18px]" />}
            />
            <StatTile
              value={stats.correctPct != null ? `${stats.correctPct}%` : "—"}
              label="верных ответов в тестах"
              color="#15803d"
              icon={<Svg d={ICON_TARGET} className="size-[18px]" />}
            />
            <StatTile
              value={`${stats.bestStreak} ${plural(stats.bestStreak, ["день", "дня", "дней"])}`}
              label="рекорд серии"
              color="#e9110b"
              icon={<IconFlame size={18} />}
            />
            <StatTile
              value={String(stats.trades)}
              label={plural(stats.trades, ["сделка совершена", "сделки совершены", "сделок совершено"])}
              color="#1d4ed8"
              icon={<Svg d={ICON_TRADE} className="size-[18px]" />}
            />
            <StatTile
              value={String(stats.examsPassed)}
              label={plural(stats.examsPassed, ["экзамен блока сдан", "экзамена блоков сдано", "экзаменов блоков сдано"])}
              color="#e6a800"
              icon={<Svg d={ICON_EXAM} className="size-[18px]" />}
            />
            <StatTile
              value={String(stats.testsPassed)}
              label={plural(stats.testsPassed, ["тест пройден", "теста пройдено", "тестов пройдено"])}
              color="#522c80"
              icon={<IconCheck size={18} />}
            />
          </div>
        </div>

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

        <div className="flex flex-col gap-1 rounded-3xl bg-white pt-4 pb-1" data-testid="profile-events">
          <span className={`${cardTitle} px-4 pb-2`}>Последние события</span>
          {events.length === 0 ? (
            <span className="border-t border-line px-4 py-4 text-sm leading-snug text-t2">
              Здесь появятся пройденные уроки, сданные тесты, новые уровни и сделки.
            </span>
          ) : (
            events.map((e) => (
              <div key={e.key} className="flex min-h-14 items-center gap-3 border-t border-line px-4 py-2.5">
                <EventIcon kind={e.kind} />
                <span className="flex-1 text-sm leading-[1.3] font-medium">{e.text}</span>
                <span className="text-xs whitespace-nowrap text-t2">{shortDate(e.at)}</span>
              </div>
            ))
          )}
        </div>

        <SignOutButton />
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
