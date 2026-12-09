"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconHome, IconLearn, IconPortfolio, IconProfile, IconRating } from "@/components/icons";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; icon: (p: { className?: string }) => React.ReactNode; soon?: boolean };

// Порядок — как в макете «1 · Портфель»: Главная в центре.
export const NAV_ITEMS: NavItem[] = [
  { href: "/market", label: "Портфель", icon: IconPortfolio },
  { href: "/learn", label: "Обучение", icon: IconLearn },
  { href: "/", label: "Главная", icon: IconHome },
  // Рейтинг ещё не готов — метка «Скоро»
  { href: "/rating", label: "Рейтинг", icon: IconRating, soon: true },
  { href: "/profile", label: "Профиль", icon: IconProfile },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * На вложенных экранах Портфеля (бумага, каталог, операции…) и Обучения (урок, тест, экзамен), а также в сторис и новостях меню нет —
 * как в макетах: там своя кнопка «Назад», на экране бумаги внизу «Купить / Продать».
 */
export function hidesBottomNav(pathname: string) {
  return pathname.startsWith("/market/") || pathname.startsWith("/learn/") || pathname.startsWith("/news/");
}

/** `hideSoon` — демо-стенд: разделов «Скоро» (Рейтинг) не показываем вовсе. */
export function BottomNav({ hideSoon = false }: { hideSoon?: boolean }) {
  const pathname = usePathname();
  if (hidesBottomNav(pathname)) return null;
  const items = hideSoon ? NAV_ITEMS.filter((i) => !i.soon) : NAV_ITEMS;

  return (
    <nav
      aria-label="Основная навигация"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-hair bg-white pb-[max(20px,env(safe-area-inset-bottom))]"
    >
      <ul className="mx-auto flex max-w-md px-1 pt-2">
        {items.map(({ href, label, icon: Icon, soon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                aria-label={soon ? `${label} — скоро` : undefined}
                className={cn(
                  "relative flex min-h-12 flex-col items-center justify-center gap-1 text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                  active ? "text-brand" : "text-t2 hover:text-ink",
                )}
              >
                <Icon />
                <span>{label}</span>
                {soon && (
                  <span
                    aria-hidden
                    data-testid="nav-soon"
                    className="absolute top-0 left-1/2 ml-1 rounded-md bg-hair px-1 text-[9px] leading-[14px] font-semibold text-t2"
                  >
                    Скоро
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
