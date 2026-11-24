import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { loadSecurity } from "@/components/security/load";
import { SecurityShell } from "@/components/security/shell";
import { marketData } from "@/config/economy";
import { formatInt, formatOpensAt, formatPct1, formatRub, plural } from "@/lib/format";
import { miniBook } from "@/lib/market/indicators";

/** Цена в стакане — без знака валюты, как в макете («312,48»). */
const bookPrice = (v: number) => formatRub(v).replace(/ ₽$/, "");

async function Book({ params }: { params: Promise<{ secid: string }> }) {
  const data = await loadSecurity(params);
  const { view, market } = data;
  const q = view.quote;
  // Вне торгов и при устаревших данных стакан не показываем: он был бы неправдой
  const book = market.open && q && !q.stale ? miniBook(q) : null;
  const lot = `${formatInt(view.lotSize)} ${plural(view.lotSize, ["акция", "акции", "акций"])}`;

  if (!book) {
    const opensAt = !market.open && market.opensAt ? new Date(market.opensAt) : null;
    return (
      <SecurityShell data={data} tab="book">
        <div className="flex flex-col gap-1.5 rounded-[20px] bg-white px-4 py-8 text-center">
          <span className="text-[17px] font-bold">Стакан виден во время торгов</span>
          <span className="text-sm text-t2">
            {opensAt
              ? `Биржа откроется ${formatOpensAt(opensAt, new Date(market.now))}`
              : q?.stale
                ? "Данные биржи задерживаются — покажем стакан, как только они появятся"
                : "Сейчас по бумаге нет заявок"}
          </span>
        </div>
      </SecurityShell>
    );
  }

  const maxLots = Math.max(book.bidLots ?? 0, book.offerLots ?? 0);
  const width = (lots: number | null) => (lots && maxLots ? Math.round((lots / maxLots) * 100) : 0);
  const row = "relative flex h-10 items-center justify-between px-4 text-[15px] font-medium tabular-nums";

  return (
    <SecurityShell data={data} tab="book">
      <AutoRefresh seconds={marketData.clientRefreshSeconds} />
      <div className="overflow-hidden rounded-[20px] bg-white">
        <div className="flex justify-between px-4 pt-3 pb-2 text-[13px] font-medium text-t2">
          <span>Лучшая цена, ₽</span>
          <span>Всего заявок, лотов</span>
        </div>
        <div className={row} aria-label={`Лучшая цена продажи ${bookPrice(book.offer)}`}>
          <i className="absolute inset-y-0 right-0 block" style={{ width: `${width(book.offerLots)}%`, background: "rgba(233,17,11,.12)" }} />
          <span className="relative text-neg">{bookPrice(book.offer)}</span>
          <span className="relative text-right">
            <span className="mr-1.5 text-[13px] font-normal text-t2">всего заявок на продажу</span>
            {book.offerLots != null ? formatInt(book.offerLots) : "—"}
          </span>
        </div>
        <div className="flex items-center justify-between bg-page px-4 py-2.5 text-[13px]">
          <span className="text-t2">Спред</span>
          <span className="font-semibold">
            {formatRub(book.spread, { decimals: book.spread < 0.01 ? 4 : 2 })} ·{" "}
            {formatPct1(book.spreadPct, { signed: false, decimals: 3 })}
          </span>
        </div>
        <div className={row} aria-label={`Лучшая цена покупки ${bookPrice(book.bid)}`}>
          <i className="absolute inset-y-0 right-0 block" style={{ width: `${width(book.bidLots)}%`, background: "rgba(34,197,94,.2)" }} />
          <span className="relative text-pos">{bookPrice(book.bid)}</span>
          <span className="relative text-right">
            <span className="mr-1.5 text-[13px] font-normal text-t2">всего заявок на покупку</span>
            {book.bidLots != null ? formatInt(book.bidLots) : "—"}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 rounded-[20px] bg-white p-4">
        {book.buyPct != null && book.sellPct != null && (
          <>
            <div className="flex justify-between text-sm font-semibold">
              <span>Покупатели {book.buyPct}%</span>
              <span>Продавцы {book.sellPct}%</span>
            </div>
            <div className="flex h-2 gap-0.5 overflow-hidden rounded" role="img" aria-label={`Покупатели ${book.buyPct}%, продавцы ${book.sellPct}%`}>
              <div className="bg-buy" style={{ width: `${book.buyPct}%` }} />
              <div className="bg-neg" style={{ width: `${book.sellPct}%` }} />
            </div>
          </>
        )}
        <span className="text-[13px] text-t2">
          Слева — лучшие цены, справа — объём всех заявок в очереди биржи, а не только по лучшей цене. Данные с
          задержкой 15 минут. Сделка в игре проходит по последней цене.
          Размер лота — {lot}.
        </span>
      </div>
    </SecurityShell>
  );
}

/** «2.2 · Бумага — Стакан»: мини-стакан из бесплатных данных ISS. */
export default function BookPage({ params }: PageProps<"/market/[secid]/book">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-[20px] bg-white" />}>
      <Book params={params} />
    </Suspense>
  );
}
