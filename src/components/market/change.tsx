import { formatMoney, formatPct } from "@/lib/format";
import { cn } from "@/lib/utils";

function tone(n: number) {
  return n > 0 ? "text-gain" : n < 0 ? "text-loss" : "text-muted-foreground";
}

/** Изменение в процентах, цветом: рост — зелёный, падение — красный. */
export function PctChange({ value, className }: { value: number | null; className?: string }) {
  if (value == null) return <span className={cn("text-muted-foreground", className)}>—</span>;
  return <span className={cn(tone(value), className)}>{formatPct(value)}</span>;
}

/** Изменение в рубликах и процентах: «+120,50 ₽ (+1,20 %)». */
export function MoneyChange({
  abs,
  pct,
  className,
}: {
  abs: number | string;
  pct: number | null;
  className?: string;
}) {
  const n = Number(abs);
  return (
    <span className={cn(tone(n), className)}>
      {formatMoney(n, { signed: true })}
      {pct != null && ` (${formatPct(pct)})`}
    </span>
  );
}
