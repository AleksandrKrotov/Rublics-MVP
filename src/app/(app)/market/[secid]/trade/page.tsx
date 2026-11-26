import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/market/ui";
import { InstrumentAvatar } from "@/components/market/instrument-avatar";
import { classLabel } from "@/components/security/shell";
import { QuoteStatus } from "@/components/market/quote-status";
import { MATURED_TEXT } from "@/lib/bonds/maturity";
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
    <div className="-mt-2 flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <BackButton href={`/market/${view.secid}`} />
        <InstrumentAvatar secid={view.secid} name={view.name} />
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-[17px] font-bold">Сделка · {view.name}</h1>
          <p className="m-0 text-[13px] text-t2">
            {view.secid} · {classLabel(view.type)}
          </p>
        </div>
      </div>
      <QuoteStatus quote={view.quote} market={market} />
      {view.matured ? (
        <p className="rounded-[20px] bg-white px-4 py-6 text-center text-sm text-t2">{MATURED_TEXT}</p>
      ) : view.quote && (!market.open || !view.quote.stale) ? (
        <TradeForm
          marketOpen={market.open}
          opensAt={market.opensAt}
          now={market.now}
          secid={view.secid}
          shortName={view.shortName}
          instrumentType={view.type}
          accruedPerUnit={view.bond?.accruedInterest ?? null}
          initialSide={side === "SELL" ? "SELL" : "BUY"}
          price={view.quote.last}
          lotSize={view.lotSize}
          cash={view.cash}
          positionQty={view.position?.freeQuantity ?? 0}
        />
      ) : (
        <p className="rounded-[20px] bg-white px-4 py-6 text-center text-sm text-t2">
          Сделки по этой бумаге сейчас недоступны: нет свежих данных с биржи.
        </p>
      )}
    </div>
  );
}

export default function TradePage({ params, searchParams }: PageProps<"/market/[secid]/trade">) {
  return (
    <Suspense fallback={<div className="h-[28rem] animate-pulse rounded-[20px] bg-white" />}>
      <TradeScreen params={params} searchParams={searchParams} />
    </Suspense>
  );
}
