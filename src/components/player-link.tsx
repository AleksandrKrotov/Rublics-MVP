// Ник игрока ссылкой на его профиль (/players/<ник>). Для рейтинга, друзей и других экранов, где виден чужой ник.
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Адрес профиля игрока по нику (поиск без учёта регистра; свой ник ведёт на /profile). */
export function playerHref(nickname: string) {
  return `/players/${encodeURIComponent(nickname)}`;
}

export function PlayerLink({ nickname, className, children }: { nickname: string; className?: string; children?: React.ReactNode }) {
  return (
    <Link href={playerHref(nickname)} className={cn("outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring", className)}>
      {children ?? nickname}
    </Link>
  );
}
