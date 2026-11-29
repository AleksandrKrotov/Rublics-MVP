// Общие карточки «Обзора» профиля — свой (макет «13») и чужой (макет «14»): статистика и последние события.
import { IconBuy, IconCheck, IconFlame, IconLearn, IconMedal, IconSell, IconStar, IconTrophy } from "@/components/icons";
import { cardTitle, pcard, Svg } from "@/components/profile/profile-header";
import { plural } from "@/lib/format";
import type { ProfileEvent } from "@/lib/profile/service";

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

export type ProfileStats = {
  lessonsDone: number;
  correctPct: number | null;
  bestStreak: number;
  trades: number;
  examsPassed: number;
  testsPassed: number;
};

export function ProfileStatsCard({ stats }: { stats: ProfileStats }) {
  return (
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
  );
}

export function ProfileEventsCard({ events, empty }: { events: Pick<ProfileEvent, "key" | "kind" | "text" | "at">[]; empty: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-3xl bg-white pt-4 pb-1" data-testid="profile-events">
      <span className={`${cardTitle} px-4 pb-2`}>Последние события</span>
      {events.length === 0 ? (
        <span className="border-t border-line px-4 py-4 text-sm leading-snug text-t2">
          {empty}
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
  );
}
