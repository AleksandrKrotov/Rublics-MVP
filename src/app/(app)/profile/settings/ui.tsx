// Общие куски экранов настроек (макеты «15», «15.1»).
import Link from "next/link";
import { cn } from "@/lib/utils";

export function BackHeader({ title, href }: { title: string; href: string }) {
  return (
    <div className="-mt-2 flex items-center gap-2 pb-1">
      <Link
        href={href}
        aria-label="Назад"
        className="flex size-11 flex-none items-center justify-center rounded-full bg-white outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <svg viewBox="0 0 24 24" aria-hidden className="ic" width="24" height="24">
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </Link>
      <h1 className="flex-1 text-xl font-bold">{title}</h1>
    </div>
  );
}

export function RowIcon({ d }: { d: string }) {
  return (
    <span className="flex size-9 flex-none items-center justify-center rounded-full bg-page">
      <svg viewBox="0 0 24 24" aria-hidden className="ic size-[18px]" width="18" height="18">
        <path d={d} />
      </svg>
    </span>
  );
}

export function Chevron() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="ic size-5 text-t2" width="20" height="20">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

export const row = "flex min-h-16 items-center gap-3 px-4 py-3";
export const rowSep = "border-t border-[#f1f1ee]";
export const btn = (tone: "k" | "g" | "r" | "w") =>
  cn(
    "flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
    { k: "bg-ink text-white", g: "bg-page", r: "bg-brand text-white", w: "bg-white" }[tone],
  );
