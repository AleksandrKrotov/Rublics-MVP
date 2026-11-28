// Оформление достижений — макеты «8.1», «13.1», «13.5»: цвета редкости, подписи, иконки по коду.
import type { AchievementRarity } from "@/generated/prisma/enums";

export type RarityStyle = { label: string; filter: string | null; solid: string; ink: string; ring: string; chipBg: string; chipFg: string };

/** Бронза → «Обычная», Серебро → «Редкая», Золото → «Эпическая», Легенда → «Легендарная». Мем — только во «Все». */
export const RARITY: Record<AchievementRarity, RarityStyle> = {
  BRONZE: { label: "Обычная", filter: "Обычные", solid: "#22c55e", ink: "#000000", ring: "#dcfce7", chipBg: "#dcfce7", chipFg: "#15803d" },
  SILVER: { label: "Редкая", filter: "Редкие", solid: "#3b82f6", ink: "#ffffff", ring: "#dbeafe", chipBg: "#dbeafe", chipFg: "#1d4ed8" },
  GOLD: { label: "Эпическая", filter: "Эпические", solid: "#e9110b", ink: "#ffffff", ring: "#fce2e1", chipBg: "#fce2e1", chipFg: "#e9110b" },
  LEGEND: {
    label: "Легендарная",
    filter: "Легендарные",
    solid: "linear-gradient(135deg,#ffca04,#e6a800)",
    ink: "#000000",
    ring: "#fff1b8",
    chipBg: "#fff1b8",
    chipFg: "#7a5b00",
  },
  MEME: { label: "Мем", filter: null, solid: "#522c80", ink: "#ffffff", ring: "#ede7f5", chipBg: "#ede7f5", chipFg: "#522c80" },
};

export const RARITY_FILTERS: AchievementRarity[] = ["BRONZE", "SILVER", "GOLD", "LEGEND"];

const I = {
  book: "M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13",
  doc: "M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6",
  docCheck: "M7 3h8l4 4v14H7zM15 3v4h4M10 13l2 2 4-4",
  flame: "M12 3c1 3 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z",
  chart: "M4 20h16M7 16v-5M12 16V6M17 16v-8",
  trend: "M4 17l6-6 4 4 6-7M14 8h6v6",
  clock: "M12 5a8 8 0 100 16 8 8 0 000-16zM12 9v4l3 2M9 2h6",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  trophy: "M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3",
  pie: "M12 3v9h9M12 3a9 9 0 109 9",
  cap: "M3 9l9-5 9 5-9 5zM7 11.5V16c0 1 2.2 2.5 5 2.5s5-1.5 5-2.5v-4.5",
  bank: "M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18",
  star: "M12 3.5l2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9.9l6-.9z",
  back: "M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3",
  question: "M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.5a2.5 2.5 0 015 .5c0 1.7-2.5 2-2.5 4M12 17h.01",
};

export const LOCK_ICON = "M7 11V8a5 5 0 0110 0v3M5 11h14v9H5z";

const BY_CODE: Record<string, string> = {
  first_step: I.book,
  excellent: I.trophy,
  mistakes_fixed: I.docCheck,
  clean_streak: I.star,
  graduate: I.cap,
  bookworm: I.book,
  academic: I.trophy,
  what_test: I.question,
  first_trade: I.chart,
  first_bond: I.doc,
  state_creditor: I.bank,
  insurance: I.shield,
  not_one_basket: I.pie,
  patient: I.clock,
  strategist: I.trend,
  week_in: I.flame,
  month_on_exchange: I.flame,
  returned: I.back,
};

export function achievementIcon(code: string) {
  return BY_CODE[code] ?? I.trophy;
}

/** «18 ноября». */
export function achievementDate(iso: string) {
  return new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "long" }).format(new Date(iso));
}

export function sharePctText(pct: number) {
  if (pct <= 0) return "Пока ни у кого нет — стань первым";
  if (pct < 1) return "Получили меньше 1% игроков";
  return `Получили ${pct}% игроков`;
}
