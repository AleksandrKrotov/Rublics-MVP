import Link from "next/link";
import { cn } from "@/lib/utils";

/** Переключатель «События / Активные заявки» из макета «4 · Операции». */
export function OperationsSwitch({ active }: { active: "events" | "orders" }) {
  const items = [
    { id: "events", href: "/market/operations", label: "События" },
    { id: "orders", href: "/market/operations/orders", label: "Активные заявки" },
  ] as const;
  return (
    <nav aria-label="Раздел операций" className="flex rounded-xl bg-hair p-0.5">
      {items.map((i) => (
        <Link
          key={i.id}
          href={i.href}
          aria-current={active === i.id ? "page" : undefined}
          className={cn(
            "flex h-9 flex-1 items-center justify-center rounded-[10px] text-sm font-semibold",
            active === i.id ? "bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,.1)]" : "text-t2",
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
