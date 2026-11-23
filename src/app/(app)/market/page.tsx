import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { MoneyChange } from "@/components/market/change";
import { formatMoney } from "@/lib/format";
import { getPortfolioView, getStockList } from "@/lib/market/queries";
import { requireReadyPlayer } from "@/lib/player";
import { StockList } from "./stock-list";

async function PortfolioCard() {
  const user = await requireReadyPlayer();
  const view = await getPortfolioView(user.id);
  if (!view) return null;
  return (
    <Link
      href="/market/portfolio"
      className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 outline-none transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex-1 space-y-0.5">
        <p className="text-sm text-muted-foreground">Мой портфель</p>
        <p className="text-xl font-semibold">{formatMoney(view.total)}</p>
        <p className="text-sm">
          <MoneyChange abs={view.day.abs} pct={view.day.pct} /> <span className="text-muted-foreground">за день</span>
        </p>
        <p className="text-sm text-muted-foreground">Свободно: {formatMoney(view.cash)}</p>
      </div>
      <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
    </Link>
  );
}

async function Stocks() {
  const user = await requireReadyPlayer();
  const items = await getStockList(user.id);
  return <StockList items={items} />;
}

export default function MarketPage() {
  return (
    <section className="space-y-5">
      <div className="space-y-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Биржа</h1>
        <p className="text-sm text-muted-foreground">
          Настоящие цены Мосбиржи с задержкой 15 минут. Деньги — виртуальные.
        </p>
      </div>
      <Suspense fallback={<div className="h-32 animate-pulse rounded-2xl bg-muted" />}>
        <PortfolioCard />
      </Suspense>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" />}>
        <Stocks />
      </Suspense>
    </section>
  );
}
