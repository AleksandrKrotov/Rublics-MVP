// Строки «Событий» (макеты «4 · Операции — События» и «2.5 · Бумага — События»): сделки, закрытые заявки, выплаты.

import { IconBuy, IconClose, IconDividend, IconSell } from "@/components/icons";
import { formatDateMsk, formatInt, formatRub } from "@/lib/format";
import { orderDescription, ORDER_TAG } from "@/lib/trading/orders-math";
import type { ClosedOrderEvent, PayoutEvent } from "@/lib/trading/queries";
import { cn } from "@/lib/utils";

export const eventRowClass = "flex min-h-16 items-center gap-3 px-4 py-3";

/** Итог сделки для игрока: покупка — списание (сумма + НКД + комиссия), продажа — зачисление (сумма + НКД − комиссия). */
export function tradeTotal(t: { side: "BUY" | "SELL"; amount: string; accrued?: string; commission: string }) {
  const gross = Number(t.amount) + Number(t.accrued ?? 0);
  return t.side === "BUY" ? -(gross + Number(t.commission)) : gross - Number(t.commission);
}

const STATUS_TITLE = { CANCELLED: "Заявка удалена", EXPIRED: "Срок заявки истёк", REJECTED: "Заявка не исполнена" } as const;

export function orderKindLabel(type: ClosedOrderEvent["type"], side: "BUY" | "SELL") {
  if (type === "LIMIT") return side === "BUY" ? "Лимитная покупка" : "Лимитная продажа";
  return ORDER_TAG[type];
}

export function OrderEventRow({ e, withName, divider }: { e: ClosedOrderEvent; withName?: boolean; divider?: boolean }) {
  const desc = orderDescription(e.type, e.side, formatInt(e.quantity), formatRub(e.level, { decimals: "auto" }));
  return (
    <div className={cn(eventRowClass, divider && "border-t border-line")}>
      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-hair text-t2">
        <IconClose size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-semibold">
          {STATUS_TITLE[e.status]}
          {withName ? ` · ${e.name}` : ""}
        </span>
        <span className="text-[13px] text-t2">
          {orderKindLabel(e.type, e.side)} · {desc}
          {e.status === "REJECTED" && e.reason ? ` · ${e.reason}` : ""}
          {e.status !== "REJECTED" && e.side === "BUY" ? " · резерв вернулся" : ""}
        </span>
      </div>
    </div>
  );
}

export function PayoutEventRow({ e, withName, withDate, divider }: { e: PayoutEvent; withName?: boolean; withDate?: boolean; divider?: boolean }) {
  return (
    <div className={cn(eventRowClass, divider && "border-t border-line")}>
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-full"
        style={{ background: "#ede7f5", color: "#522c80" }}
      >
        <IconDividend size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-semibold">
          {e.title}
          {withName ? ` · ${e.name}` : ""}
        </span>
        <span className="text-[13px] text-t2">
          {[withDate ? formatDateMsk(e.at, true).replace(/ г\.$/, "") : null, e.quantity ? `${formatInt(e.quantity)} шт` : null]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
      <span className="text-[15px] font-semibold whitespace-nowrap text-pos">
        {formatRub(e.amount, { decimals: "auto", signed: true })}
      </span>
    </div>
  );
}

export function TradeIcon({ buy }: { buy: boolean }) {
  return (
    <span
      aria-hidden
      className="flex size-10 flex-none items-center justify-center rounded-full"
      style={buy ? { background: "#dcfce7", color: "#15803d" } : { background: "#fee2e2", color: "#b91c1c" }}
    >
      {buy ? <IconBuy size={20} /> : <IconSell size={20} />}
    </span>
  );
}
