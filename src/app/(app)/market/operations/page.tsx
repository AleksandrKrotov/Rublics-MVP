import { Suspense } from "react";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { InstrumentAvatar } from "@/components/market/instrument-avatar";
import { formatDateMsk, formatInt, formatMoney, formatPrice, formatTimeMsk } from "@/lib/format";
import { getOperations } from "@/lib/market/queries";
import { mskDayKey } from "@/lib/market/time";
import { requireReadyPlayer } from "@/lib/player";
import { cn } from "@/lib/utils";

async function Operations() {
  const user = await requireReadyPlayer();
  const ops = await getOperations(user.id);

  if (ops.length === 0) {
    return (
      <p className="rounded-2xl bg-muted/50 px-4 py-8 text-center text-sm text-muted-foreground">
        Сделок пока не было. Они появятся здесь после первой покупки.
      </p>
    );
  }

  // Группировка по дням (МСК)
  const groups = new Map<string, typeof ops>();
  for (const op of ops) {
    const key = mskDayKey(op.executedAt);
    groups.set(key, [...(groups.get(key) ?? []), op]);
  }

  return (
    <div className="space-y-5">
      {[...groups.values()].map((list) => (
        <section key={mskDayKey(list[0].executedAt)} className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">{formatDateMsk(list[0].executedAt)}</h2>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {list.map((op) => {
              const buy = op.side === "BUY";
              const total = buy ? -(Number(op.amount) + Number(op.commission)) : Number(op.amount) - Number(op.commission);
              return (
                <li key={op.id}>
                  <Link
                    href={`/market/${op.secid}`}
                    className="flex items-center gap-3 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
                  >
                    <InstrumentAvatar secid={op.secid} name={op.shortName} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">
                        {buy ? "Покупка" : "Продажа"} · {op.shortName}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {formatInt(op.quantity)} шт. × {formatPrice(op.price)} · {formatTimeMsk(op.executedAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={cn("font-medium", buy ? "text-foreground" : "text-gain")}>
                        {formatMoney(total, { signed: true })}
                      </p>
                      <p className="text-xs text-muted-foreground">комиссия {formatMoney(op.commission)}</p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function OperationsPage() {
  return (
    <section className="space-y-5">
      <BackLink href="/market/portfolio" label="Портфель" />
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Операции</h1>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-muted" />}>
        <Operations />
      </Suspense>
    </section>
  );
}
