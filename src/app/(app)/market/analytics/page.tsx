import { Suspense } from "react";
import { IconAnalytics } from "@/components/icons";
import { ScreenHeader } from "@/components/market/ui";
import { requireReadyPlayer } from "@/lib/player";

async function Soon() {
  await requireReadyPlayer();
  return (
      <div className="flex flex-col items-center gap-2 rounded-[20px] bg-white px-4 py-10 text-center">
        <i className="flex size-12 items-center justify-center rounded-2xl bg-page text-t2 not-italic">
          <IconAnalytics />
        </i>
        <span className="text-[17px] font-bold">Скоро</span>
        <span className="text-sm text-t2">Здесь появится разбор портфеля: доли бумаг, отрасли и доходность</span>
      </div>
  );
}

/** Аналитика портфеля — позже. */
export default function AnalyticsPage() {
  return (
    <section className="-mt-2 flex flex-col gap-4">
      <ScreenHeader back="/market" title="Аналитика" />
      <Suspense fallback={<div className="h-48 animate-pulse rounded-[20px] bg-white" />}>
        <Soon />
      </Suspense>
    </section>
  );
}
