import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { getPortfolioView } from "@/lib/market/queries";
import { requireReadyPlayer } from "@/lib/player";
import { PortfolioView } from "./portfolio-view";

async function PortfolioScreen() {
  const user = await requireReadyPlayer();
  const view = await getPortfolioView(user.id);
  if (!view) return <p className="text-muted-foreground">Портфель не найден.</p>;
  return <PortfolioView view={view} />;
}

export default function PortfolioPage() {
  return (
    <section className="space-y-5">
      <BackLink href="/market" label="Биржа" />
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Мой портфель</h1>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" />}>
        <PortfolioScreen />
      </Suspense>
    </section>
  );
}
