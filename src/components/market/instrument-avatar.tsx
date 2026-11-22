import { cn } from "@/lib/utils";

// Логотипов пока нет (только локальные файлы, без внешних картинок) — кружок с буквами.
// Цвет стабилен для тикера.
function hue(secid: string) {
  let h = 0;
  for (const ch of secid) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function InstrumentAvatar({
  secid,
  name,
  size = "md",
}: {
  secid: string;
  name: string;
  size?: "md" | "lg";
}) {
  const letters = name.replace(/[^A-Za-zА-Яа-яЁё]/g, "").slice(0, 2) || secid.slice(0, 2);
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold text-white",
        size === "md" ? "size-10 text-sm" : "size-14 text-lg",
      )}
      style={{ backgroundColor: `oklch(0.6 0.13 ${hue(secid)})` }}
    >
      {letters.charAt(0).toUpperCase()}
      {letters.charAt(1).toLowerCase()}
    </span>
  );
}
