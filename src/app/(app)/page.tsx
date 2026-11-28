import { Suspense } from "react";
import Link from "next/link";
import { CoinBadge } from "@/components/coin-badge";
import { HScroller } from "@/components/h-scroller";
import { IconChevronRight } from "@/components/icons";
import { DayTimer } from "@/components/home/day-timer";
import { TradeLeaders } from "@/components/home/trade-leaders";
import { ListCard, SectionTitle } from "@/components/market/ui";
import { StoryCards } from "@/components/news/story-cards";
import { SECTORS } from "@/content/companies/sectors";
import { formatInt, formatPct1, plural } from "@/lib/format";
import { activeBlock } from "@/lib/learning/path";
import { getLearningOverview, getStreakWeek } from "@/lib/learning/service";
import { sectorSummaries, tradeLeaders } from "@/lib/market/catalog";
import { getStockList } from "@/lib/market/queries";
import { listStories } from "@/lib/news/queries";
import { getCoins } from "@/lib/achievements/queries";
import { requireReadyPlayer } from "@/lib/player";
import { cn } from "@/lib/utils";

// Сколько лидеров торгов показывать в каждой вкладке (как в макете)
const LEADERS_SHOWN = 4;

function Svg({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("flex-none fill-none stroke-current stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round]", className)}>
      <path d={d} />
    </svg>
  );
}

const ICONS = {
  check: "M5 12.5l4.5 4.5L19 7.5",
  clock: "M12 5a8 8 0 100 16 8 8 0 000-16zM12 9v4l3 2M9 2h6",
  flag: "M5 21V4M5 5h12l-2 4 2 4H5",
  quiz: "M12 5a8 8 0 100 16 8 8 0 000-16zM12 9v4l3 2M9 2h6",
  stocks: "M3 17l6-6 4 4 8-8M15 7h6v6",
  bonds: "M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6",
  funds: "M12 3v9h9M21 12a9 9 0 11-9-9",
  futures: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  fx: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v10M9 10h4.5a1.5 1.5 0 010 3H9",
};

function Soon() {
  return <span className="flex h-6 flex-none items-center rounded-xl bg-hair px-2.5 text-xs font-semibold text-t2">Скоро</span>;
}

/** Огонь серии из макета. */
function Flame() {
  return (
    <svg viewBox="0 0 48 56" width="44" height="52" aria-hidden>
      <path d="M24 2c2 10 16 16 16 31a16 16 0 01-32 0c0-6 3-10 6-13 0 6 3 9 6 9 0-9-4-15 4-27z" fill="#e9110b" />
      <path d="M24 54a9 9 0 01-9-9c0-5 4-7 5-11 3 3 4 5 4 8 2-1 3-3 3-6 3 3 6 6 6 9a9 9 0 01-9 9z" fill="#ffb4b0" />
    </svg>
  );
}

async function Home() {
  const user = await requireReadyPlayer();
  const [stories, learning, week, items] = await Promise.all([
    listStories(user.id),
    getLearningOverview(user.id),
    getStreakWeek(user.id),
    getStockList(user.id),
  ]);
  const { level, streak } = learning;

  // Текущий блок обучения — тот, где следующий шаг; всё пройдено — последний открытый
  const current = learning.current;
  const block = activeBlock(learning.path);
  const lessons = block?.steps.filter((s) => s.kind === "LESSON" && !s.comingSoon) ?? [];
  const passed = lessons.filter((l) => l.status === "passed").length;
  const total = lessons.length;
  const stepHref = current?.href ?? "/learn";

  const leaders = {
    turnover: tradeLeaders(items, "turnover", LEADERS_SHOWN),
    up: tradeLeaders(items, "up", LEADERS_SHOWN),
    down: tradeLeaders(items, "down", LEADERS_SHOWN),
  };
  const sectors = sectorSummaries(items);
  const xpPct = level.levelNeed ? Math.min(100, (level.levelXp / level.levelNeed) * 100) : 100;

  return (
    <>
      {stories.length > 0 && (
        <div className="flex flex-col gap-2">
          <SectionTitle>Актуальные новости</SectionTitle>
          <StoryCards stories={stories} />
        </div>
      )}

      {/* Серия, уровень и XP. Заморозки и место в рейтинге — позже. */}
      <Link
        href="/learn"
        data-testid="streak-card"
        aria-label={`Серия ${streak.current} ${plural(streak.current, ["день", "дня", "дней"])}, уровень ${level.level}. Открыть обучение`}
        className="flex flex-col gap-4 rounded-[28px] bg-white p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-stretch gap-3">
          <div className="flex w-[116px] flex-none flex-col items-center justify-center gap-0.5 rounded-3xl bg-page px-2 py-3.5">
            <Flame />
            <span className="text-[34px] leading-[1.1] font-bold" data-testid="streak-count">
              {streak.current}
            </span>
            <span className="text-xs font-medium text-t2">{plural(streak.current, ["день подряд", "дня подряд", "дней подряд"])}</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5">
            <span className="flex h-11 items-center justify-center gap-1.5 rounded-[22px] bg-ink text-[15px] font-bold text-white">
              <Svg d={streak.todayDone ? ICONS.check : ICONS.clock} className="size-[18px]" />
              {streak.todayDone ? "Серия продлена" : <DayTimer today={week.today} />}
            </span>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[17px] font-bold">{level.title}</span>
                <span className="text-[13px] font-medium whitespace-nowrap text-t2">ур. {level.level}</span>
              </div>
              <div className="h-2 overflow-hidden rounded bg-hair" role="progressbar" aria-label="Опыт до следующего уровня" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(xpPct)}>
                <i className="block h-full rounded bg-brand" style={{ width: `${xpPct}%` }} />
              </div>
              {level.levelNeed != null ? (
                <div className="flex justify-between text-[13px]">
                  <span className="font-semibold">
                    {formatInt(level.levelXp)}
                    <span className="font-medium text-t2"> / {formatInt(level.levelNeed)} XP</span>
                  </span>
                  <span className="text-t2">до ур. {level.level + 1}</span>
                </div>
              ) : (
                <span className="text-[13px] text-t2">{formatInt(level.xp)} XP · максимальный уровень</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex gap-0.5" aria-label="Серия за неделю" role="list">
          {week.days.map((d) => (
            <div
              key={d.key}
              role="listitem"
              className={cn("flex flex-1 flex-col items-center gap-1.5 text-xs font-medium", d.today ? "font-bold text-ink" : "text-t2")}
            >
              <div
                aria-label={d.done ? "выполнено" : d.today ? "сегодня" : "пропуск"}
                className={cn(
                  "flex size-[34px] items-center justify-center rounded-full",
                  d.done ? "bg-brand text-white" : d.today ? "border-2 border-dashed border-brand bg-white" : "bg-hair",
                )}
              >
                {d.done && <Svg d={ICONS.check} className="size-[18px]" />}
              </div>
              {d.label}
            </div>
          ))}
        </div>
        <span className="-mt-1 text-center text-[13px] text-t2">
          {streak.todayDone ? "Сегодня серия уже продлена. Возвращайся завтра" : "Пройди урок или тест сегодня, чтобы продлить серию"}
        </span>
      </Link>

      {block && (
        <Link
          href={stepHref}
          className="flex items-center gap-4 rounded-3xl bg-violet py-[18px] pr-4 pl-5 text-white outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-[13px] font-medium opacity-85">Продолжить обучение</span>
            <span className="text-[22px] leading-[1.2] font-bold">{block.title}</span>
            <div className="mt-2 h-1.5 overflow-hidden rounded-[3px] bg-white/25">
              <div className="h-full rounded-[3px] bg-white" style={{ width: `${total ? (passed / total) * 100 : 0}%` }} />
            </div>
            <span className="text-[13px] opacity-85">
              Пройдено {passed} из {total} {plural(total, ["урока", "уроков", "уроков"])}
            </span>
          </div>
          <span className="flex size-12 flex-none items-center justify-center rounded-full bg-white text-violet">
            <IconChevronRight />
          </span>
        </Link>
      )}

      <div className="flex flex-col gap-2">
        <SectionTitle>Вызовы и квесты</SectionTitle>
        <ListCard>
          {[
            { icon: ICONS.flag, title: "Квесты", text: "Проходи квесты-истории" },
            { icon: ICONS.quiz, title: "Викторина", text: "Вопросы на время" },
          ].map((r, i) => (
            <div key={r.title} aria-disabled className={cn("flex min-h-16 items-center gap-3 px-4 py-3", i > 0 && "border-t border-line")}>
              <span className="flex size-10 flex-none items-center justify-center rounded-full bg-page text-t2">
                <Svg d={r.icon} className="size-5" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[15px] font-semibold text-t2">{r.title}</span>
                <span className="text-[13px] text-t2">{r.text}</span>
              </div>
              <Soon />
            </div>
          ))}
        </ListCard>
      </div>

      <div className="flex flex-col gap-2">
        <SectionTitle>Лидеры торгов за день</SectionTitle>
        <TradeLeaders leaders={leaders} />
      </div>

      {sectors.length > 0 && (
        <div className="flex flex-col gap-2">
          <SectionTitle>Секторы компаний</SectionTitle>
          <HScroller className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4" data-testid="sectors" aria-label="Секторы компаний">
            {sectors.map((s) => (
              <Link
                key={s.id}
                href={`/market/catalog?sector=${s.id}`}
                className="relative flex size-[300px] max-w-[calc(var(--app-w,100vw)-56px)] flex-none flex-col justify-between overflow-hidden rounded-[28px] p-5 text-white outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{ background: SECTORS[s.id].bg }}
              >
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden
                  className="absolute -top-3 -right-3 size-[190px] fill-none stroke-current stroke-[0.9] opacity-30 [stroke-linecap:round] [stroke-linejoin:round]"
                >
                  <path d={SECTORS[s.id].icon} />
                </svg>
                <span className="relative flex h-7 items-center self-start rounded-[14px] bg-white/20 px-3 text-[13px] font-semibold">
                  {s.count} {plural(s.count, ["компания", "компании", "компаний"])}
                </span>
                <div className="relative flex flex-col gap-1.5">
                  <span className="text-[26px] leading-[1.15] font-bold">{s.name}</span>
                  <span className="text-sm font-medium">{s.changePct != null ? `${formatPct1(s.changePct)} за день` : "нет данных за день"}</span>
                </div>
              </Link>
            ))}
          </HScroller>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <SectionTitle>Каталог инструментов</SectionTitle>
        <ListCard>
          {[
            { name: "Акции", icon: ICONS.stocks, href: "/market/catalog?class=stock" },
            { name: "Облигации", icon: ICONS.bonds, href: "/market/catalog?class=bond" },
            { name: "Фонды", icon: ICONS.funds },
            { name: "Фьючерсы", icon: ICONS.futures },
            { name: "Валюта и металлы", icon: ICONS.fx },
          ].map((k, i) => {
            const inner = (
              <>
                <span className={cn("flex size-10 flex-none items-center justify-center rounded-full bg-page", !k.href && "text-t2")}>
                  <Svg d={k.icon} className="size-5" />
                </span>
                <span className={cn("flex-1 text-base font-semibold", !k.href && "text-t2")}>{k.name}</span>
                {k.href ? <IconChevronRight size={20} className="text-t2" /> : <Soon />}
              </>
            );
            const cls = cn("flex min-h-16 items-center gap-3 px-4 py-3", i > 0 && "border-t border-line");
            return k.href ? (
              <Link key={k.name} href={k.href} className={cn(cls, "outline-none hover:bg-page/60 focus-visible:bg-page")}>
                {inner}
              </Link>
            ) : (
              <div key={k.name} aria-disabled className={cls}>
                {inner}
              </div>
            );
          })}
        </ListCard>
      </div>
    </>
  );
}

/** Баланс монет в шапке Главной. */
async function HomeCoins() {
  const user = await requireReadyPlayer();
  return <CoinBadge coins={await getCoins(user.id)} />;
}

/** Главная — макет «7 · Главная». */
export default function HomePage() {
  return (
    <section className="flex flex-col gap-5">
      <div className="flex min-h-10 items-center justify-between pt-2">
        <h1 className="m-0 text-[28px] font-bold">Главная</h1>
        <Suspense fallback={<span className="h-11 w-20 animate-pulse rounded-[22px] bg-white" />}>
          <HomeCoins />
        </Suspense>
      </div>
      <Suspense
        fallback={
          <>
            <div className="h-24 animate-pulse rounded-3xl bg-white" />
            <div className="h-64 animate-pulse rounded-[28px] bg-white" />
          </>
        }
      >
        <Home />
      </Suspense>
    </section>
  );
}
