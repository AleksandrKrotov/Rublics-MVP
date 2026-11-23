import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { InstrumentAvatar } from "@/components/market/instrument-avatar";
import { MarketClosedNotice, QuoteStatus } from "@/components/market/quote-status";
import { getInstrumentView, getMarketView } from "@/lib/market/queries";
import { requireReadyPlayer } from "@/lib/player";
import { safeDecode } from "@/lib/safe-redirect";
import { TradeForm } from "./trade-form";

async function TradeScreen({
  params,
  searchParams,
}: {
  params: Promise<{ secid: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireReadyPlayer();
  const { secid } = await params;
  const { side } = await searchParams;
  const [view, market] = await Promise.all([
    getInstrumentView(user.id, safeDecode(secid)),
    getMarketView(),
  ]);
  if (!view) notFound();

  return (
    <div className="space-y-5">
      <BackLink href={`/market/${view.secid}`} label={view.shortName} />
      <div className="flex items-center gap-3">
        <InstrumentAvatar secid={view.secid} name={view.shortName} />
        <div>
          <h1 className="font-heading text-xl font-semibold tracking-tight">Сделка · {view.shortName}</h1>
          <p className="text-sm text-muted-foreground">{view.secid}</p>
        </div>
      </div>
      <QuoteStatus quote={view.quote} market={market} />
      {!market.open ? (
        <MarketClosedNotice market={market} />
      ) : view.quote && !view.quote.stale ? (
        <TradeForm
          secid={view.secid}
          shortName={view.shortName}
          initialSide={side === "SELL" ? "SELL" : "BUY"}
          price={view.quote.last}
          lotSize={view.lotSize}
          cash={view.cash}
          positionQty={view.position?.quantity ?? 0}
        />
      ) : (
        <p className="rounded-2xl bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">
          Сделки по этой бумаге сейчас недоступны: нет свежих данных с биржи.
        </p>
      )}
    </div>
  );
}

export default function TradePage({ params, searchParams }: PageProps<"/market/[secid]/trade">) {
  return (
    <Suspense fallback={<div className="h-[28rem] animate-pulse rounded-2xl bg-muted" />}>
      <TradeScreen params={params} searchParams={searchParams} />
    </Suspense>
  );
}
