// Плитка достижения (макеты «8.1», «13.1», витрина «13»). Получено — цвет редкости, нет — серая,
// скрытое и не полученное — «???» с замком.
import type { AchievementItem } from "@/lib/achievements/queries";
import { achievementIcon, LOCK_ICON, RARITY } from "@/components/achievements/meta";

export function tileView(a: Pick<AchievementItem, "code" | "title" | "rarity" | "hidden" | "target" | "progress" | "unlockedAt">) {
  const got = Boolean(a.unlockedAt);
  const secret = a.hidden && !got;
  const r = RARITY[a.rarity];
  return {
    got,
    secret,
    name: secret ? "???" : a.title,
    icon: secret ? LOCK_ICON : achievementIcon(a.code),
    sub: got ? "Получено" : a.target && !secret ? `${a.progress}/${a.target}` : r.label,
    rarity: r,
  };
}

export function AchievementBadge({ icon, got, rarity, size = 56 }: { icon: string; got: boolean; rarity: (typeof RARITY)[keyof typeof RARITY]; size?: number }) {
  const big = size >= 80;
  return (
    <span
      className="flex flex-none items-center justify-center rounded-full"
      style={{
        width: size,
        height: size,
        background: got ? rarity.solid : "#ececE8",
        color: got ? rarity.ink : "#6b6b6b",
        boxShadow: got ? `0 0 0 ${big ? 8 : 4}px ${rarity.ring}` : "none",
      }}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="ic" style={{ width: size / 2, height: size / 2 }}>
        <path d={icon} />
      </svg>
    </span>
  );
}

export const tileClass =
  "flex min-h-[132px] flex-col items-center justify-start gap-2.5 rounded-[20px] bg-white px-2 py-3 text-center outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function TileFace({ a }: { a: Parameters<typeof tileView>[0] }) {
  const v = tileView(a);
  return (
    <>
      <span className="mt-1">
        <AchievementBadge icon={v.icon} got={v.got} rarity={v.rarity} />
      </span>
      <span className="text-xs leading-[1.2] font-semibold">{v.name}</span>
      <span className="text-[11px] font-semibold" style={{ color: v.got ? "#15803d" : "#6b6b6b" }}>
        {v.sub}
      </span>
    </>
  );
}

export function tileBorder(a: Parameters<typeof tileView>[0]) {
  const v = tileView(a);
  return { border: `1.5px solid ${v.got ? v.rarity.ring : "transparent"}` };
}
