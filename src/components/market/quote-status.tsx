import { AlertTriangle } from "lucide-react";
import { quoteStatusText } from "@/lib/format";
import type { QuoteDto } from "@/lib/market/queries";

/** Статус данных биржи по бумаге: торги, время цены, задержка. */
export function QuoteStatus({ quote }: { quote: QuoteDto | null }) {
  if (!quote) {
    return (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <AlertTriangle className="size-4" aria-hidden />
        Нет данных с биржи — цена появится, как только придут котировки
      </p>
    );
  }
  return (
    <div className="space-y-1 text-sm text-muted-foreground">
      <p>{quoteStatusText(quote)}</p>
      {quote.stale && (
        <p className="flex items-center gap-1.5 text-loss">
          <AlertTriangle className="size-4" aria-hidden />
          Данные биржи задерживаются — обновим, как только они появятся
        </p>
      )}
    </div>
  );
}
