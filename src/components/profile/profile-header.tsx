// Шапка профиля и вкладки — макеты «13 · Профиль — Обзор» и «15.5 · Профиль нового игрока».
// Персонаж, жильё, монеты, лига, «Изменить образ» и «Настройки» — следующие задачи: места-заглушки без чисел.
import Link from "next/link";
import { IconFlame, IconProfile } from "@/components/icons";
import { levels } from "@/config/economy";
import { formatDateNumeric, plural } from "@/lib/format";
import { cn } from "@/lib/utils";

type Header = {
  nickname: string;
  joinedAt: Date;
  level: { level: number; title: string; xp: number; levelXp: number; levelNeed: number | null; nextLevelXp: number | null };
  streak: { current: number };
};

const ICON_CAL = "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4";
const ICON_SHIRT = "M8 4l-5 3 2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 01-8 0z";
const ICON_GEAR =
  "M12 9a3 3 0 100 6 3 3 0 000-6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z";

export function Svg({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("ic", className)} width="24" height="24">
      <path d={d} />
    </svg>
  );
}

export function Soon({ className }: { className?: string }) {
  return (
    <span className={cn("flex h-5 flex-none items-center rounded-lg bg-hair px-1.5 text-[10px] font-semibold text-t2", className)}>
      Скоро
    </span>
  );
}

/** Цвет кружка уровня и рамки аватара: до первой рамки — зелёный, дальше — по рамкам уровней (levels.frames). */
function levelTone(level: number) {
  const frames = Object.keys(levels.frames).map(Number).sort((a, b) => a - b);
  if (level >= frames[frames.length - 1]) return { bg: "#e6a800", ring: "#fff1b8" };
  if (level >= frames[1]) return { bg: "#e9110b", ring: "#fce2e1" };
  if (level >= frames[0]) return { bg: "#522c80", ring: "#ede7f5" };
  return { bg: "#22c55e", ring: "#dcfce7" };
}

function frameColor(level: number) {
  const reached = Object.entries(levels.frames)
    .map(([lv, f]) => [Number(lv), f] as const)
    .filter(([lv]) => level >= lv)
    .at(-1)?.[1];
  return reached === "gold" ? "#e6a800" : reached === "silver" ? "#9ca3af" : reached === "bronze" ? "#b45309" : "#d4d4cf";
}

export function ProfileHeader({ data }: { data: Header }) {
  const { level, streak } = data;
  const tone = levelTone(level.level);
  const pct = level.levelNeed ? Math.min(100, (level.levelXp / level.levelNeed) * 100) : 100;
  const left = level.nextLevelXp != null ? level.nextLevelXp - level.xp : 0;

  return (
    <div className="-mx-4 -mt-6 flex flex-col">
      {/* Место под персонажа и жильё (следующие задачи) */}
      <div
        className="relative flex h-[300px] items-center justify-center overflow-hidden bg-[linear-gradient(180deg,#ede7f5_0%,#fce2e1_100%)]"
        data-testid="profile-hero"
      >
        <span className="flex flex-col items-center gap-2 text-violet/60">
          <span className="flex size-24 items-center justify-center rounded-full border-2 border-dashed border-violet/30">
            <IconProfile size={44} />
          </span>
          <span className="text-[13px] font-semibold">Персонаж и жильё — скоро</span>
        </span>
        {/* Монеты — место без числа */}
        <span
          className="absolute top-3.5 left-4 flex h-11 items-center gap-1.5 rounded-[22px] bg-violet pr-3.5 pl-3 text-sm font-semibold text-white"
          aria-label="Монеты — скоро"
        >
          <span className="size-5 rounded-full border-2 border-white/70" aria-hidden />
          Монеты
        </span>
      </div>

      <div className="relative mx-4 -mt-7 flex flex-col gap-3.5 rounded-[28px] bg-white p-4">
        <div className="flex items-center gap-3">
          <span className="flex size-14 flex-none rounded-full p-1" style={{ background: frameColor(level.level) }}>
            <span className="flex size-12 items-end justify-center overflow-hidden rounded-full bg-violet-soft text-violet">
              <IconProfile size={40} className="translate-y-1" />
            </span>
          </span>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
            <h1 className="max-w-full truncate text-[22px] leading-[1.15] font-bold" data-testid="profile-nickname">
              {data.nickname}
            </h1>
            <span className="text-sm text-t2">{level.title}</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className="flex size-9 flex-none items-center justify-center rounded-full text-base font-bold text-white"
            style={{ background: tone.bg, boxShadow: `0 0 0 3px ${tone.ring}` }}
          >
            {level.level}
          </span>
          <span className="flex flex-1 flex-col gap-px">
            <span className="text-sm font-bold" data-testid="profile-level">
              Уровень {level.level}
            </span>
            <span className="text-xs text-t2">
              {level.nextLevelXp != null ? `до уровня ${level.level + 1} нужно ещё ${left} XP` : "максимальный уровень"}
            </span>
          </span>
          {level.levelNeed != null && (
            <span className="text-[13px] font-semibold whitespace-nowrap">
              {level.levelXp} / {level.levelNeed} XP
            </span>
          )}
        </div>
        <div className="h-2 overflow-hidden rounded bg-hair" role="progressbar" aria-label="XP до следующего уровня" aria-valuenow={Math.round(pct)}>
          <i className="block h-full rounded bg-brand" style={{ width: `${pct}%` }} />
        </div>

        <div className="flex flex-wrap gap-2">
          <span className="inline-flex h-8 items-center gap-1.5 rounded-2xl bg-page px-3 text-[13px] font-semibold whitespace-nowrap" data-testid="profile-streak">
            <IconFlame size={18} className="text-brand" />
            {streak.current > 0 ? `${streak.current} ${plural(streak.current, ["день", "дня", "дней"])} подряд` : "Серии пока нет"}
          </span>
          <span className="inline-flex h-8 items-center gap-1.5 rounded-2xl bg-page px-3 text-[13px] font-semibold whitespace-nowrap">
            <Svg d={ICON_CAL} className="size-[18px] text-t2" />С нами с {formatDateNumeric(data.joinedAt)}
          </span>
        </div>

        <div className="flex gap-2">
          {[
            { label: "Изменить образ", d: ICON_SHIRT },
            { label: "Настройки", d: ICON_GEAR },
          ].map((b) => (
            <span
              key={b.label}
              aria-disabled
              className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1 rounded-2xl bg-page px-2 text-[13px] font-semibold whitespace-nowrap text-t2"
            >
              <Svg d={b.d} className="size-[18px]" />
              {b.label}
              <Soon />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export type ProfileTab = "overview" | "portfolio" | "learning";
const TABS: { id: ProfileTab | "achievements" | "wardrobe"; label: string; href?: string }[] = [
  { id: "overview", label: "Обзор", href: "/profile" },
  { id: "achievements", label: "Достижения" },
  { id: "portfolio", label: "Портфель", href: "/profile/portfolio" },
  { id: "learning", label: "Обучение", href: "/profile/learning" },
  { id: "wardrobe", label: "Гардероб" },
];

/** Вкладки профиля. Достижения и Гардероб — позже («Скоро»). */
export function ProfileTabs({ active }: { active: ProfileTab }) {
  return (
    <nav aria-label="Разделы профиля" className="no-scrollbar -mx-1 mt-4 flex gap-[3px] overflow-x-auto">
      {TABS.map((t) =>
        t.href ? (
          <Link
            key={t.id}
            href={t.href}
            aria-current={t.id === active ? "page" : undefined}
            className={cn(
              "flex h-9 flex-auto items-center justify-center rounded-[18px] px-[7px] text-[13px] font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring",
              t.id === active ? "bg-ink text-white" : "bg-white",
            )}
          >
            {t.label}
          </Link>
        ) : (
          <span
            key={t.id}
            aria-disabled
            title="Скоро"
            className="relative flex h-9 flex-auto items-center justify-center rounded-[18px] bg-white px-[7px] text-[13px] font-medium whitespace-nowrap text-t2/70"
          >
            {t.label}
            <span className="sr-only"> — скоро</span>
          </span>
        ),
      )}
    </nav>
  );
}

/** Звёзды прочности. */
export function StrengthStars({ stars, max, size = 22 }: { stars: number; max: number; size?: number }) {
  return (
    <span role="img" aria-label={`Прочность портфеля: ${stars} из ${max}`} className="flex gap-0.5" data-testid="strength-stars">
      {Array.from({ length: max }, (_, i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden>
          <path
            d="M12 3.5l2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9.9l6-.9z"
            fill={i < stars ? "#e6a800" : "#ececE8"}
            stroke={i < stars ? "#e6a800" : "#d4d4cf"}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </span>
  );
}

export const pcard = "flex flex-col gap-3 rounded-3xl bg-white p-4";
export const cardTitle = "text-[17px] font-bold";
