// «Прогресс» — макет «8.1 · Прогресс достижения и уровни»: уровень и XP, вкладки «Достижения» и «Уровни».
// Вкладка — адрес (?tab=levels), ?a=<code> — сразу открыть карточку достижения (из тоста «Новая ачивка»).
import { Suspense } from "react";
import Link from "next/link";
import { AchievementsBoard } from "@/components/achievements/achievements-board";
import { IconCheck, IconLock } from "@/components/icons";
import { BackButton } from "@/components/market/ui";
import { housing, levels, profile } from "@/config/economy";
import { getAchievements } from "@/lib/achievements/queries";
import { formatInt } from "@/lib/format";
import { getLearningOverview } from "@/lib/learning/service";
import { requireReadyPlayer } from "@/lib/player";
import { cn } from "@/lib/utils";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const FRAME_NAMES: Record<string, string> = { bronze: "Бронзовая", silver: "Серебряная", gold: "Золотая" };

/** Что даёт уровень — только то, что есть в игре: рамка, рублики, новое жильё. */
function levelRewards(level: number): string[] {
  const out: string[] = [];
  if (level === 1) out.push("Доступ к урокам и портфелю");
  const frame = (levels.frames as Record<number, string>)[level];
  if (frame) out.push(`${FRAME_NAMES[frame] ?? ""} рамка аватара`.trim());
  const rubliks = levels.rublikRewards[level];
  if (rubliks) out.push(`+${formatInt(rubliks)} рубликов на биржу`);
  const home = housing.stages.find((s) => s.minLevel === level && level > 1);
  if (home) out.push(`Новое жильё: ${home.name}`);
  if (out.length === 0) out.push(`Титул «${levels.titles[level - 1]}»`);
  return out;
}

function XpBar({ levelXp, levelNeed, level }: { levelXp: number; levelNeed: number | null; level: number }) {
  const pct = levelNeed ? Math.min(100, (levelXp / levelNeed) * 100) : 100;
  return (
    <span className="flex flex-col gap-1.5">
      <span className="block h-1.5 overflow-hidden rounded-[3px] bg-hair" role="progressbar" aria-label="Опыт до следующего уровня" aria-valuenow={Math.round(pct)}>
        <i className="block h-full rounded-[3px] bg-brand" style={{ width: `${pct}%` }} />
      </span>
      {levelNeed != null ? (
        <span className="flex justify-between text-[13px]">
          <span className="font-semibold">
            {formatInt(levelXp)} / {formatInt(levelNeed)} XP
          </span>
          <span className="text-t2">до уровня {level + 1}</span>
        </span>
      ) : (
        <span className="text-[13px] text-t2">Максимальный уровень</span>
      )}
    </span>
  );
}

async function Progress({ searchParams }: PageProps<"/learn/achievements">) {
  const user = await requireReadyPlayer();
  const [overview, items, sp] = await Promise.all([getLearningOverview(user.id), getAchievements(user.id), searchParams]);
  const { level } = overview;
  const tab = first(sp.tab) === "levels" ? "levels" : "achievements";
  const got = items.filter((a) => a.unlockedAt).length;

  return (
    <>
      <div className="flex items-center gap-3">
        <BackButton href="/learn" />
        <h1 className="text-[28px] font-bold">Прогресс</h1>
      </div>

      <div className="flex flex-col gap-3.5 rounded-3xl bg-white p-4" data-testid="progress-level">
        <span className="flex items-center gap-3.5">
          <span className="flex size-14 flex-none items-center justify-center rounded-full bg-brand text-2xl font-bold text-white" aria-hidden>
            {level.level}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[13px] font-medium text-t2">
              Уровень {level.level} из {levels.max}
            </span>
            <span className="truncate text-xl font-bold">{level.title}</span>
          </span>
        </span>
        <XpBar levelXp={level.levelXp} levelNeed={level.levelNeed} level={level.level} />
      </div>

      <nav className="flex gap-1 rounded-[26px] bg-white p-1" aria-label="Прогресс">
        {[
          { id: "achievements", href: "/learn/achievements", label: "Достижения", count: `${got}/${items.length}` },
          { id: "levels", href: "/learn/achievements?tab=levels", label: "Уровни", count: `${level.level}/${levels.max}` },
        ].map((t) => (
          <Link
            key={t.id}
            href={t.href}
            replace
            aria-current={tab === t.id ? "page" : undefined}
            className={cn(
              "flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[22px] text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
              tab === t.id ? "bg-ink text-white" : "",
            )}
          >
            {t.label} <span className={tab === t.id ? "opacity-70" : "text-t2"}>{t.count}</span>
          </Link>
        ))}
      </nav>

      {tab === "achievements" ? (
        <AchievementsBoard items={items} showcaseSlots={profile.showcaseSlots} initialCode={first(sp.a) ?? null} />
      ) : (
        <div className="flex flex-col gap-2" data-testid="levels-list">
          <span className="px-1 pb-1 text-[13px] leading-[1.4] text-t2">
            Уровень растёт за XP: их дают уроки, тесты, экзамены и достижения. Каждый новый уровень открывает награды.
          </span>
          {Array.from({ length: levels.max }, (_, i) => i + 1).map((n) => {
            const cur = n === level.level;
            const done = n < level.level;
            return (
              <div
                key={n}
                className={cn(
                  "flex flex-col gap-3 rounded-[20px] p-3.5",
                  cur ? "border-[1.5px] border-brand bg-white" : done ? "border-[1.5px] border-transparent bg-white" : "border-[1.5px] border-dashed border-[#d4d4cf]",
                )}
              >
                <span className="flex items-center gap-3">
                  <span
                    className={cn(
                      "flex size-10 flex-none items-center justify-center rounded-full text-base font-bold",
                      cur ? "bg-brand text-white" : done ? "bg-[#22c55e] text-black" : "bg-hair text-t2",
                    )}
                    aria-hidden
                  >
                    {n}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("text-[15px] font-semibold", !cur && !done && "text-t2")}>{levels.titles[n - 1]}</span>
                    <span className="text-xs leading-snug text-t2">{levelRewards(n).join(" · ")}</span>
                  </span>
                  {done && (
                    <>
                      <IconCheck size={20} className="text-pos" />
                      <span className="sr-only">Пройден</span>
                    </>
                  )}
                  {cur && <span className="rounded-xl bg-[#fce2e1] px-2.5 py-1 text-xs font-bold text-brand">Сейчас</span>}
                  {!cur && !done && (
                    <>
                      <IconLock size={20} className="text-t2" />
                      <span className="sr-only">Ещё закрыт</span>
                    </>
                  )}
                </span>
                {cur && <XpBar levelXp={level.levelXp} levelNeed={level.levelNeed} level={level.level} />}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

export default function ProgressPage(props: PageProps<"/learn/achievements">) {
  return (
    <section className="flex flex-col gap-4">
      <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-3xl bg-white" />}>
        <Progress {...props} />
      </Suspense>
    </section>
  );
}
