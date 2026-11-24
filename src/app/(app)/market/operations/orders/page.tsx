import { Suspense } from "react";
import { OperationsSwitch } from "@/components/market/operations-switch";
import { EmptyCard, ScreenHeader } from "@/components/market/ui";
import { requireReadyPlayer } from "@/lib/player";

async function Orders() {
  await requireReadyPlayer();
  // Лимитные и стоп-заявки появятся позже; рыночные исполняются сразу и сюда не попадают.
  return <EmptyCard title="Нет активных заявок" text="Выставленные заявки появятся здесь" />;
}

/** «4 · Операции — Активные заявки». */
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
