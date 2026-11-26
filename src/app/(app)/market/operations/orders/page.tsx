import { Suspense } from "react";
import { OperationsSwitch } from "@/components/market/operations-switch";
import { EmptyCard, ScreenHeader } from "@/components/market/ui";
import { requireReadyPlayer } from "@/lib/player";
import { getActiveOrders } from "@/lib/trading/queries";
import { ActiveOrdersList } from "./orders-list";

async function Orders() {
  const user = await requireReadyPlayer();
  const orders = await getActiveOrders(user.id);
  if (orders.length === 0) return <EmptyCard title="Нет активных заявок" text="Выставленные заявки появятся здесь" />;
  return <ActiveOrdersList orders={orders} />;
}

/** «4 · Операции — Активные заявки»: лимитные и отложенные (SL, TP, SB), удаление с подтверждением. */
export default function OrdersPage() {
  return (
    <section className="-mt-2 flex flex-col gap-4">
      <ScreenHeader back="/market" title="Операции" />
      <OperationsSwitch active="orders" />
      <Suspense fallback={<div className="h-32 animate-pulse rounded-[20px] bg-white" />}>
        <Orders />
      </Suspense>
    </section>
  );
}
