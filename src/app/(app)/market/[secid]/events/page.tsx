import { Suspense } from "react";
import { eventRowClass, OrderEventRow, PayoutEventRow, TradeIcon, tradeTotal } from "@/components/market/event-rows";
import { loadSecurity } from "@/components/security/load";
import { SecurityShell } from "@/components/security/shell";
import { formatDateMsk, formatInt, formatRub } from "@/lib/format";
import { getOperations } from "@/lib/market/queries";
import { getClosedOrderEvents, getPayoutEvents } from "@/lib/trading/queries";
import { cn } from "@/lib/utils";

async function Events({ params }: { params: Promise<{ secid: string }> }) {
  const data = await loadSecurity(params);
  // Только свои события: id игрока — из сессии (loadSecurity → requireReadyPlayer)
  const [trades, orders, payouts] = await Promise.all([
    getOperations(data.user.id, 200, data.view.secid),
    getClosedOrderEvents(data.user.id, 200, data.view.secid),
    getPayoutEvents(data.user.id, 200, data.view.secid),
  ]);
  const items = [
    ...trades.map((t) => ({ kind: "trade" as const, at: t.executedAt, ...t })),
    ...orders.map((o) => ({ kind: "order" as const, ...o })),
    ...payouts.map((p) => ({ kind: "payout" as const, ...p })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const what = data.view.type === "BOND" ? "облигации" : "бумаге";

  return (
    <SecurityShell data={data} tab="events">
      {items.length === 0 ? (
        <div className="flex flex-col gap-1.5 rounded-[20px] bg-white px-4 py-8 text-center">
          <span className="text-[17px] font-bold">Событий пока не было</span>
          <span className="text-sm text-t2">Здесь появятся твои сделки, заявки и выплаты по этой {what}</span>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[20px] bg-white">
          {items.map((e, i) => {
            if (e.kind === "order") return <OrderEventRow key={`o-${e.id}`} e={e} divider={i > 0} />;
            if (e.kind === "payout") return <PayoutEventRow key={`p-${e.id}`} e={e} withDate divider={i > 0} />;
            const buy = e.side === "BUY";
            return (
              <div key={`t-${e.id}`} className={cn(eventRowClass, "min-h-[68px]", i > 0 && "border-t border-line")}>
                <TradeIcon buy={buy} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[15px] font-semibold">{buy ? "Покупка" : "Продажа"}</span>
                  <span className="text-[13px] text-t2">
                    {formatDateMsk(e.executedAt, true).replace(/ г\.$/, "")} · {formatInt(e.quantity)} шт по{" "}
                    {formatRub(e.price, { decimals: "auto" })}
                    {Number(e.accrued) > 0 ? ` · НКД ${formatRub(e.accrued, { decimals: "auto" })}` : ""}
                  </span>
                </div>
                <span className={cn("text-[15px] font-semibold whitespace-nowrap", !buy && "text-pos")}>
                  {formatRub(tradeTotal(e), { decimals: "auto", signed: true })}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </SecurityShell>
  );
}

/** «2.5 · Бумага — События»: сделки, закрытые заявки и выплаты игрока по этой бумаге. */
export default function EventsPage({ params }: PageProps<"/market/[secid]/events">) {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded-[20px] bg-white" />}>
      <Events params={params} />
    </Suspense>
  );
}
