// Иконки из макетов (design/*): контур 24×24, толщина 1.8, скругления — класс .ic в globals.css.
// Пути повторяют макеты один в один, поэтому не lucide.

import { cn } from "@/lib/utils";

type IconProps = { className?: string; size?: number; filled?: boolean };

function make(paths: React.ReactNode) {
  return function Icon({ className, size = 24, filled }: IconProps) {
    return (
      <svg
        className={cn("ic", className)}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        aria-hidden="true"
        style={filled ? { fill: "currentColor" } : undefined}
      >
        {paths}
      </svg>
    );
  };
}

export const IconSearch = make(
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </>,
);
export const IconBack = make(<path d="M15 6l-6 6 6 6" />);
export const IconChevronRight = make(<path d="M9 6l6 6-6 6" />);
export const IconChevronDown = make(<path d="M6 9l6 6 6-6" />);
export const IconChevronUp = make(<path d="M6 15l6-6 6 6" />);
export const IconOperations = make(<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />);
export const IconAnalytics = make(<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8" />);
export const IconCatalog = make(
  <>
    <rect x="4" y="4" width="7" height="7" rx="1.5" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" />
    <rect x="13" y="13" width="7" height="7" rx="1.5" />
  </>,
);
export const IconStar = make(<path d="M12 3.5l2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9.9l6-.9z" />);
export const IconQuestion = make(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.5a2.5 2.5 0 114 2c-.8.6-1.5 1-1.5 2M12 17h.01" />
  </>,
);
export const IconPlay = make(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M10 8.5l5 3.5-5 3.5z" />
  </>,
);
export const IconCards = make(
  <>
    <rect x="4" y="5" width="16" height="14" rx="2" />
    <path d="M8 10h8M8 14h5" />
  </>,
);
export const IconBuy = make(<path d="M7 17L17 7M9 7h8v8" />);
export const IconSell = make(<path d="M17 7L7 17M15 17H7V9" />);
export const IconDividend = make(<path d="M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v10M9 10h4.5a1.5 1.5 0 010 3H9" />);
export const IconPlus = make(<path d="M12 5v14M5 12h14" />);
export const IconSortDesc = make(<path d="M12 5v14M6 13l6 6 6-6" />);
export const IconSortAsc = make(<path d="M12 19V5M6 11l6-6 6 6" />);

// Нижнее меню
export const IconPortfolio = make(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 3v9h9" />
  </>,
);
export const IconLearn = make(
  <>
    <path d="M3 9l9-5 9 5-9 5z" />
    <path d="M7 11.5V16c0 1 2.2 2.5 5 2.5s5-1.5 5-2.5v-4.5" />
  </>,
);
export const IconHome = make(<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />);
export const IconRating = make(
  <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3" />,
);
export const IconProfile = make(
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
  </>,
);

// Обучение (в стиле иконок макетов)
export const IconFlame = make(<path d="M12 21c-3.9 0-7-2.8-7-6.6 0-3.1 2-5.2 3.6-7 .4 1.8 1.4 3 2.6 3.6C11 7.4 12.4 4.6 14.8 3c-.3 2.6.6 4.6 2.2 6.4 1.2 1.4 2 3 2 5 0 3.8-3.1 6.6-7 6.6z" />);
export const IconSnow = make(<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" />);
export const IconLock = make(
  <>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 018 0v3" />
  </>,
);
export const IconCheck = make(<path d="M5 12.5l4.5 4.5L19 7.5" />);
export const IconTrophy = make(
  <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3" />,
);
export const IconBolt = make(<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" />);
export const IconTimer = make(
  <>
    <circle cx="12" cy="13" r="8" />
    <path d="M12 9v4l2.5 2.5M9.5 2.5h5" />
  </>,
);
export const IconMedal = make(
  <>
    <circle cx="12" cy="15" r="6" />
    <path d="M8.5 9.5L6 3h4l2 4 2-4h4l-2.5 6.5" />
  </>,
);
export const IconClose = make(<path d="M6 6l12 12M18 6L6 18" />);
