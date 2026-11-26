import { AlertTriangle, Clock } from "lucide-react";
import { formatOpensAt, quoteStatusText } from "@/lib/format";
import type { MarketView, QuoteDto } from "@/lib/market/queries";

/** Статус данных биржи по бумаге: идут ли торги (по расписанию), время цены, задержка. */
export function QuoteStatus({ quote, market }: { quote: QuoteDto | null; market?: MarketView }) {
  if (!quote) {
    return (
      <p className="flex items-center gap-1.5 text-[13px] text-t2">
        <AlertTriangle className="size-4" aria-hidden />
        Нет данных с биржи — цена появится, как только придут котировки
      </p>
    );
  }
  return (
    <div className="space-y-1 text-[13px] text-t2">
      <p>{quoteStatusText(quote, market?.open)}</p>
      {quote.stale && (
        <p className="flex items-center gap-1.5 text-neg">
          <AlertTriangle className="size-4" aria-hidden />
          Данные биржи задерживаются — обновим, как только они появятся
        </p>
      )}
    </div>
  );
}

/** Плашка «Биржа закрыта, откроется …». */
export function MarketClosedNotice({ market }: { market: MarketView }) {
  if (market.open) return null;
  const opensAt = market.opensAt ? new Date(market.opensAt) : null;
  return (
    <div role="status" className="flex items-start gap-2 rounded-[20px] bg-white px-4 py-3 text-sm">
      <Clock className="mt-0.5 size-4 shrink-0 text-t2" aria-hidden />
      <p>
        <span className="font-semibold">Биржа закрыта</span>
        {opensAt ? `, откроется ${formatOpensAt(opensAt, new Date(market.now))}` : ""}. Сделки — во время торгов, заявки можно выставить заранее.
      </p>
    </div>
  );
}
