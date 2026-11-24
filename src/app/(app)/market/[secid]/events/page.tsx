import { Suspense } from "react";
import { IconBuy, IconSell } from "@/components/icons";
import { loadSecurity } from "@/components/security/load";
import { SecurityShell } from "@/components/security/shell";
import { formatDateMsk, formatInt, formatRub } from "@/lib/format";
import { getOperations } from "@/lib/market/queries";
import { cn } from "@/lib/utils";

async function Events({ params }: { params: Promise<{ secid: string }> }) {
  const data = await loadSecurity(params);
  // Только свои сделки: id игрока — из сессии (loadSecurity → requireReadyPlayer)
  const trades = await getOperations(data.user.id, 200, data.view.secid);
  return (
    <SecurityShell data={data} tab="events">
      {trades.length === 0 ? (
        <div className="flex flex-col gap-1.5 rounded-[20px] bg-white px-4 py-8 text-center">
          <span className="text-[17px] font-bold">Сделок пока не было</span>
          <span className="text-sm text-t2">Здесь появятся твои покупки и продажи этой бумаги</span>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[20px] bg-white">
          {trades.map((t, i) => {
            const buy = t.side === "BUY";
            const total = buy ? -(Number(t.amount) + Number(t.commission)) : Number(t.amount) - Number(t.commission);
            return (
              <div key={t.id} className={cn("flex min-h-[68px] items-center gap-3 px-4 py-3", i > 0 && "border-t border-line")}>
                <span
                  aria-hidden
                  className="flex size-10 flex-none items-center justify-center rounded-full"
                  style={buy ? { background: "#dcfce7", color: "#15803d" } : { background: "#fee2e2", color: "#b91c1c" }}
                >
                  {buy ? <IconBuy size={20} /> : <IconSell size={20} />}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[15px] font-semibold">{buy ? "Покупка" : "Продажа"}</span>
                  <span className="text-[13px] text-t2">
                    {formatDateMsk(t.executedAt, true).replace(/ г\.$/, "")} · {formatInt(t.quantity)} шт по{" "}
                    {formatRub(t.price, { decimals: "auto" })}
                  </span>
                </div>
                <span className={cn("text-[15px] font-semibold whitespace-nowrap", !buy && "text-pos")}>
                  {formatRub(total, { decimals: "auto", signed: true })}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </SecurityShell>
  );
}

/** «2.5 · Бумага — События»: сделки игрока по этой бумаге. */
export default function EventsPage({ params }: PageProps<"/market/[secid]/events">) {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded-[20px] bg-white" />}>
      <Events params={params} />
    </Suspense>
  );
}
