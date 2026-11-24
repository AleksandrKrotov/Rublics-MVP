import { cn } from "@/lib/utils";

// Логотипов пока нет (только локальные файлы, без внешних картинок) — кружок с первой буквой,
// цвета — из палитры макетов. Цвет стабилен для тикера.
const PALETTE = [
  { bg: "#dcfce7", fg: "#15803d" },
  { bg: "#dbeafe", fg: "#1d4ed8" },
  { bg: "#fee2e2", fg: "#b91c1c" },
  { bg: "#ede7f5", fg: "#522c80" },
  { bg: "#ececE8", fg: "#000000" },
];

// Как в макетах: Сбер — зелёный, Газпром — синий, Лукойл — красный, Яндекс — фиолетовый
const FIXED: Record<string, number> = { SBER: 0, GAZP: 1, LKOH: 2, YDEX: 3 };

export function avatarColors(secid: string) {
  if (secid in FIXED) return PALETTE[FIXED[secid]];
  let h = 0;
  for (const ch of secid) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return PALETTE[h % PALETTE.length];
}

export function InstrumentAvatar({ secid, name, className }: { secid: string; name: string; className?: string }) {
  const letter = (name.replace(/[^A-Za-zА-Яа-яЁё]/g, "").charAt(0) || secid.charAt(0)).toUpperCase();
  const { bg, fg } = avatarColors(secid);
  return (
    <span
      aria-hidden
      className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-[13px] font-bold", className)}
      style={{ backgroundColor: bg, color: fg }}
    >
      {letter}
    </span>
  );
}
