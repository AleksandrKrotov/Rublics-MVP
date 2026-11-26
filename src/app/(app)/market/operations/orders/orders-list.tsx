"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { InstrumentAvatar } from "@/components/market/instrument-avatar";
import { SectionTitle } from "@/components/market/ui";
import { formatDateMsk, formatInt, formatRub } from "@/lib/format";
import { orderDescription, ORDER_TAG } from "@/lib/trading/orders-math";
import type { ActiveOrder } from "@/lib/trading/queries";

/**
 * Срок заявки — спокойно, без обратного отсчёта (никаких «осталось 2 часа»): лимитная — «до конца дня»,
 * отложенная — «до 26 декабря».
 */
function validUntil(o: ActiveOrder) {
  if (o.type === "LIMIT") return "до конца дня";
  return o.expiresAt ? `до ${formatDateMsk(new Date(o.expiresAt))}` : null;
}

function describe(o: ActiveOrder) {
  return orderDescription(o.type, o.side, formatInt(o.quantity), formatRub(o.level, { decimals: "auto" }));
}

export function ActiveOrdersList({ orders }: { orders: ActiveOrder[] }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<ActiveOrder | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limits = orders.filter((o) => o.type === "LIMIT");
  const stops = orders.filter((o) => o.type !== "LIMIT");

  async function remove() {
    if (!confirm || pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(confirm.id)}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error?.message ?? "Не получилось удалить заявку. Попробуй ещё раз.");
        return;
      }
      setConfirm(null);
      router.refresh();
    } catch {
      setError("Нет связи. Попробуй ещё раз.");
    } finally {
      setPending(false);
    }
  }

  const card = (o: ActiveOrder, sub: React.ReactNode) => (
    <article key={o.id} className="flex flex-col gap-3 rounded-[20px] bg-white p-4" aria-label={`Заявка ${o.name}`}>
      <div className="flex items-center gap-3">
        <InstrumentAvatar secid={o.secid} name={o.name} />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <span className="truncate text-[15px] font-semibold">{o.name}</span>
          {sub}
          {o.type !== "LIMIT" && validUntil(o) && <span className="text-[13px] text-t2">Действует {validUntil(o)}</span>}
        </div>
        <span className="text-[17px] font-bold whitespace-nowrap">{formatRub(o.sum, { decimals: "auto" })}</span>
      </div>
      <span className="text-sm text-t2">{describe(o)}</span>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setConfirm(o);
        }}
        className="flex h-11 items-center justify-center rounded-[14px] bg-page text-sm font-semibold text-neg"
      >
        Удалить
      </button>
    </article>
  );

  return (
    <>
      {limits.length > 0 && (
        <div className="flex flex-col gap-4">
          <SectionTitle size="day">Лимитные</SectionTitle>
          {limits.map((o) =>
            card(
              o,
              <span className="text-[13px] text-t2">
                {o.side === "BUY" ? "Покупка" : "Продажа"}
                {validUntil(o) ? ` · ${validUntil(o)}` : ""}
              </span>,
            ),
          )}
        </div>
      )}
      {stops.length > 0 && (
        <div className="flex flex-col gap-4">
          <SectionTitle size="day">Отложенные</SectionTitle>
          {stops.map((o) =>
            card(
              o,
              <span
                className="inline-flex h-[22px] items-center rounded-[11px] px-2 text-xs font-bold"
                style={
                  o.side === "BUY"
                    ? { background: "rgba(34,197,94,.2)", color: "#15803d" }
                    : { background: "rgba(233,17,11,.12)", color: "#b91c1c" }
                }
              >
                {ORDER_TAG[o.type as Exclude<ActiveOrder["type"], "LIMIT">]}
              </span>,
            ),
          )}
        </div>
      )}

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/45" onClick={() => !pending && setConfirm(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Подтверждение удаления"
            className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-t-3xl bg-white px-4 pt-6 pb-[max(32px,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-1.5">
              <span className="text-xl font-bold">Удалить заявку?</span>
              <span className="text-[15px] text-t2">
                {confirm.name} · {describe(confirm)}
                {confirm.side === "BUY" ? ". Отложенные рублики вернутся в свободные." : ""}
              </span>
            </div>
            {error && (
              <p role="alert" className="m-0 text-sm text-neg">
                {error}
              </p>
            )}
            <button
              type="button"
              disabled={pending}
              onClick={() => void remove()}
              className="h-[52px] rounded-2xl bg-neg text-base font-semibold text-white disabled:opacity-60"
            >
              {pending ? "Удаляем…" : "Удалить заявку"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirm(null)}
              className="h-[52px] rounded-2xl bg-page text-base font-semibold"
            >
              Оставить
            </button>
          </div>
        </div>
      )}
    </>
  );
}
