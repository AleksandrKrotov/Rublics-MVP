import { Suspense } from "react";
import Link from "next/link";
import { IconPlus } from "@/components/icons";
import { OrderEventRow, PayoutEventRow, tradeTotal } from "@/components/market/event-rows";
import { InstrumentAvatar } from "@/components/market/instrument-avatar";
import { OperationsSwitch } from "@/components/market/operations-switch";
import { EmptyCard, ListCard, ScreenHeader } from "@/components/market/ui";
import { formatInt, formatRub } from "@/lib/format";
import { dayTitle, groupByDay } from "@/lib/market/operations";
import { getOperationsFeed, type OperationsFeedItem } from "@/lib/market/queries";
import { mskDayKey } from "@/lib/market/time";
import { requireReadyPlayer } from "@/lib/player";
import { cn } from "@/lib/utils";

const rowClass = "flex min-h-16 items-center gap-3 px-4 py-3";

function FeedRow({ item, divider }: { item: OperationsFeedItem; divider: boolean }) {
  const border = divider && "border-t border-line";
  if (item.kind === "deposit") {
    return (
      <div className={cn(rowClass, border)}>
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-soft text-violet">
          <IconPlus size={20} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-semibold">Пополнение счёта</span>
          <span className="text-[13px] text-t2">{item.label}</span>
        </div>
        <span className="text-[15px] font-semibold whitespace-nowrap text-pos">
          {formatRub(item.amount, { decimals: "auto", signed: true })}
        </span>
      </div>
    );
  }
  if (item.kind === "order") return <OrderEventRow e={item} withName divider={divider} />;
  if (item.kind === "payout") return <PayoutEventRow e={item} withName divider={divider} />;
  const buy = item.side === "BUY";
  // Сумма с НКД и комиссией: покупка — списание, продажа — зачисление
  const total = tradeTotal(item);
  return (
    <Link href={`/market/${item.secid}`} className={cn(rowClass, border, "outline-none focus-visible:bg-page")}>
      <InstrumentAvatar secid={item.secid} name={item.name} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-semibold">
          {buy ? "Покупка" : "Продажа"} · {item.name}
        </span>
        <span className="text-[13px] text-t2">
          {formatInt(item.quantity)} шт по {formatRub(item.price, { decimals: "auto" })}
        </span>
      </div>
      <span className={cn("text-[15px] font-semibold whitespace-nowrap", !buy && "text-pos")}>
        {formatRub(total, { decimals: "auto", signed: true })}
      </span>
    </Link>
  );
}

async function Feed() {
  const user = await requireReadyPlayer();
  const items = await getOperationsFeed(user.id);
  if (items.length === 0) return <EmptyCard title="Пока пусто" text="Сделки, заявки, выплаты и пополнения появятся здесь" />;
  const today = mskDayKey(new Date());
  return (
    <>
      {groupByDay(items).map((g) => (
        <section key={g.day} className="flex flex-col gap-4">
          <h2 className="m-0 mx-1 text-sm font-semibold">{dayTitle(g.day, today)}</h2>
          <ListCard>
            {g.items.map((item, i) => (
              <FeedRow key={`${item.kind}-${item.id}`} item={item} divider={i > 0} />
            ))}
          </ListCard>
        </section>
      ))}
    </>
  );
}

/** «4 · Операции — События»: сделки, закрытые заявки, выплаты по облигациям и игровые пополнения по дням. */
export default function OperationsPage() {
  return (
    <section className="-mt-2 flex flex-col gap-4">
      <ScreenHeader back="/market" title="Операции" />
      <OperationsSwitch active="events" />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-[20px] bg-white" />}>
        <Feed />
      </Suspense>
    </section>
  );
}
