import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ScreenHeader } from "@/components/market/ui";
import { getAnalytics } from "@/lib/portfolio/analytics";
import { requireReadyPlayer } from "@/lib/player";
import { AnalyticsView } from "./analytics-view";

async function Data() {
  const user = await requireReadyPlayer();
  const data = await getAnalytics(user.id);
  if (!data) notFound();
  return <AnalyticsView data={data} />;
}

/** Аналитика портфеля (макет «3 · Аналитика»): стоимость и доход за период, выплаты, структура. */
export default function AnalyticsPage() {
  return (
    <section className="-mt-2 flex flex-col gap-4">
      <ScreenHeader back="/market" title="Аналитика" />
      <Suspense
        fallback={
          <>
            <div className="h-[420px] animate-pulse rounded-3xl bg-white" />
            <div className="h-64 animate-pulse rounded-3xl bg-white" />
          </>
        }
      >
        <Data />
      </Suspense>
    </section>
  );
}
