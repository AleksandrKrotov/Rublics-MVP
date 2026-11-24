import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { BackLink } from "@/components/back-link";
import { MoneyChange, PctChange } from "@/components/market/change";
import { FavoriteButton } from "@/components/market/favorite-button";
import { InstrumentAvatar } from "@/components/market/instrument-avatar";
import { PriceChart } from "@/components/market/price-chart";
import { MarketClosedNotice, QuoteStatus } from "@/components/market/quote-status";
import { buttonVariants } from "@/components/ui/button";
import { marketData } from "@/config/economy";
import { formatInt, formatMoney, formatPrice, plural } from "@/lib/format";
import { getInstrumentView, getMarketView } from "@/lib/market/queries";
import { requireReadyPlayer } from "@/lib/player";
import { safeDecode } from "@/lib/safe-redirect";
import { cn } from "@/lib/utils";

async function InstrumentScreen({ params }: { params: Promise<{ secid: string }> }) {
  const user = await requireReadyPlayer();
  const { secid } = await params;
  const [view, market] = await Promise.all([
    getInstrumentView(user.id, safeDecode(secid)),
    getMarketView(),
  ]);
  if (!view) notFound();

  const q = view.quote;
  const dayAbs = q?.prevClose ? Number(q.last) - Number(q.prevClose) : null;
  const pos = view.position;
  // Сделки — только во время торгов и при свежих данных
  const canTrade = Boolean(q && !q.stale && market.open);

  return (
    <div className="space-y-6">
      <BackLink href="/market" label="Биржа" />

      <div className="flex items-start gap-3">
        <InstrumentAvatar secid={view.secid} name={view.shortName} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-2xl leading-tight font-semibold tracking-tight">{view.shortName}</h1>
          <p className="text-sm text-muted-foreground">
            {view.secid}
            {view.sector && ` · ${view.sector}`}
          </p>
        </div>
        <FavoriteButton secid={view.secid} initial={view.favorite} />
      </div>

      <div className="space-y-1">
        <p className="text-3xl font-semibold tracking-tight">{q ? formatPrice(q.last) : "—"}</p>
        {q && dayAbs != null && (
          <p className="text-sm">
            <MoneyChange abs={dayAbs} pct={q.changePct} />{" "}
            <span className="text-muted-foreground">за день</span>
          </p>
        )}
        {q && dayAbs == null && <PctChange value={q.changePct} className="text-sm" />}
        <QuoteStatus quote={q} market={market} />
      </div>

      {/* Во время торгов цена и хвост графика обновляются сами */}
      {market.open && <AutoRefresh seconds={marketData.clientRefreshSeconds} />}
      <PriceChart secid={view.secid} refreshSeconds={market.open ? marketData.clientRefreshSeconds : undefined} />

      {pos && (
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">В портфеле</p>
          <p className="mt-1 font-medium">
            {formatInt(pos.quantity)} {plural(pos.quantity, ["акция", "акции", "акций"])}
            {q && ` · ${formatMoney(Number(q.last) * pos.quantity)}`}
          </p>
          <p className="text-sm text-muted-foreground">Средняя цена покупки: {formatPrice(pos.avgPrice)}</p>
          {q && (
            <p className="text-sm">
              <MoneyChange
                abs={(Number(q.last) - Number(pos.avgPrice)) * pos.quantity}
                pct={(Number(q.last) / Number(pos.avgPrice) - 1) * 100}
              />{" "}
              <span className="text-muted-foreground">за всё время</span>
            </p>
          )}
        </div>
      )}

      <section className="space-y-2">
        <h2 className="font-semibold">О компании</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {view.description ?? `${view.name}. Подробное описание компании появится позже.`}
        </p>
        <p className="text-sm text-muted-foreground">
          В одном лоте {formatInt(view.lotSize)} {plural(view.lotSize, ["акция", "акции", "акций"])}.
        </p>
      </section>

      <MarketClosedNotice market={market} />

      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom)+0.5rem)] grid grid-cols-2 gap-3 bg-background/95 py-2 backdrop-blur">
        {canTrade ? (
          <Link href={`/market/${view.secid}/trade?side=BUY`} className={cn(buttonVariants({ size: "lg" }), "h-12 text-base")}>
            Купить
          </Link>
        ) : (
          <span className={cn(buttonVariants({ size: "lg" }), "pointer-events-none h-12 text-base opacity-50")} aria-disabled>
            Купить
          </span>
        )}
        {canTrade && pos ? (
          <Link
            href={`/market/${view.secid}/trade?side=SELL`}
            className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-12 text-base")}
          >
            Продать
          </Link>
        ) : (
          <span
            className={cn(buttonVariants({ size: "lg", variant: "outline" }), "pointer-events-none h-12 text-base opacity-50")}
            aria-disabled
          >
            Продать
          </span>
        )}
      </div>
    </div>
  );
}

export default function InstrumentPage({ params }: PageProps<"/market/[secid]">) {
  return (
    <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-2xl bg-muted" />}>
      <InstrumentScreen params={params} />
    </Suspense>
  );
}
