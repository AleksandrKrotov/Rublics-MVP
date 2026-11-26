import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { IconCards, IconPlay } from "@/components/icons";
import { PriceChart } from "@/components/market/price-chart";
import { MarketClosedNotice, QuoteStatus } from "@/components/market/quote-status";
import { toneClass } from "@/components/market/ui";
import { IndicatorsCard } from "@/components/security/indicators-card";
import { loadSecurity } from "@/components/security/load";
import { SecurityShell } from "@/components/security/shell";
import { COMPANY_STORIES_STUB } from "@/content/company-stories";
import { marketData } from "@/config/economy";
import { formatDateMsk, formatInt, formatPct1, formatRub, plural } from "@/lib/format";
import { asOfText, indicatorValues } from "@/lib/market/indicator-values";
import { getSecurityStats } from "@/lib/market/queries";
import { cn } from "@/lib/utils";

async function Overview({ params }: { params: Promise<{ secid: string }> }) {
  const data = await loadSecurity(params);
  const { view, market } = data;
  const q = view.quote;
  const last = q ? Number(q.last) : null;
  const stats = await getSecurityStats(view.secid, last);
  const card = stats?.card ?? null;
  const dayAbs = q?.prevClose ? Number(q.last) - Number(q.prevClose) : null;
  const pos = view.position;

  const values = indicatorValues({
    capitalization: q?.capitalization ?? null,
    valueToday: q?.valueToday ?? null,
    range: stats?.range ?? null,
    dividendYield: stats?.dividendYield ?? null,
    beta: view.beta,
    lotSize: view.lotSize,
    fundamentals: card?.fundamentals ?? null,
  });

  const header = (
    <>
      <div className="text-[36px] leading-[1.1] font-bold">{q ? formatRub(q.last) : "—"}</div>
      {q && q.changePct != null && (
        <div className={cn("text-sm font-semibold", toneClass(q.changePct))}>
          {dayAbs != null && `${formatRub(dayAbs, { signed: true })} · `}
          {formatPct1(q.changePct)} за сутки
        </div>
      )}
    </>
  );

  return (
    <SecurityShell data={data} tab="overview">
      {/* Во время торгов цена и хвост графика обновляются сами */}
      {market.open && <AutoRefresh seconds={marketData.clientRefreshSeconds} />}
      <PriceChart
        secid={view.secid}
        header={header}
        refreshSeconds={market.open ? marketData.clientRefreshSeconds : undefined}
      />
      <div className="-mt-2 text-[13px] text-t2">
        <QuoteStatus quote={q} market={market} />
      </div>
      <MarketClosedNotice market={market} />

      {pos && (
        <div className="flex flex-col gap-1 rounded-[20px] bg-white p-4">
          <span className="text-[13px] text-t2">В портфеле</span>
          <span className="text-base font-semibold">
            {formatInt(pos.quantity)}{" "}
            {plural(pos.quantity, view.type === "BOND" ? ["облигация", "облигации", "облигаций"] : ["акция", "акции", "акций"])}
            {last != null && ` · ${formatRub(last * pos.quantity)}`}
          </span>
          <span className="text-[13px] text-t2">Средняя цена покупки {formatRub(pos.avgPrice)}</span>
          {last != null && (
            <span className={cn("text-[13px] font-medium", toneClass(last - Number(pos.avgPrice)))}>
              {formatRub((last - Number(pos.avgPrice)) * pos.quantity, { signed: true })} ·{" "}
              {formatPct1((last / Number(pos.avgPrice) - 1) * 100)} за всё время
            </span>
          )}
        </div>
      )}

      {view.bond ? (
        <BondFacts bond={view.bond} last={last} />
      ) : (
        <>
      <div className="flex flex-col gap-2 rounded-[20px] bg-white p-4">
        <h2 className="m-0 text-lg font-bold">О компании</h2>
        <p className="m-0 text-sm leading-[1.45]">
          {card?.about ?? view.description ?? `${view.name}. Подробное описание компании появится позже.`}
        </p>
        <div className="flex items-center justify-between gap-3 pt-1 text-sm">
          <span className="text-t2">Эмитент</span>
          <span className="text-right font-semibold">{card?.issuer ?? view.name}</span>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="m-0 mx-1 text-lg font-bold">От представителей компании</h2>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {COMPANY_STORIES_STUB.map((s) => (
            <div
              key={s.title}
              aria-disabled="true"
              className="flex h-[196px] w-[148px] flex-none flex-col justify-between rounded-[20px] p-3.5 text-white"
              style={{ backgroundColor: s.bg }}
            >
              {s.kind === "video" ? <IconPlay size={32} /> : <IconCards size={32} />}
              <span className="text-sm leading-tight font-semibold">
                {s.title}
                <span className="mt-1 block text-xs font-medium opacity-70">Скоро</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      <IndicatorsCard values={values} asOf={card ? asOfText(card.fundamentals.asOf) : null} />
        </>
      )}
    </SecurityShell>
  );
}

/** «2.1 · Бумага — Основная» (и «Все показатели»). */
export default function SecurityPage({ params }: PageProps<"/market/[secid]">) {
  return (
    <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-[20px] bg-white" />}>
      <Overview params={params} />
    </Suspense>
  );
}

/** Облигация на Обзоре: цена в % от номинала, НКД, купон, погашение (данные ISS). */
function BondFacts({
  bond,
  last,
}: {
  bond: NonNullable<Awaited<ReturnType<typeof loadSecurity>>["view"]["bond"]>;
  last: number | null;
}) {
  const face = bond.faceValue ? Number(bond.faceValue) : null;
  const rows: [string, string][] = [
    ["Цена, % от номинала", last != null && face ? formatPct1((last / face) * 100, { signed: false, decimals: 2 }) : "—"],
    ["Номинал", face ? formatRub(face, { decimals: "auto" }) : "—"],
    ["НКД", bond.accruedInterest ? formatRub(bond.accruedInterest) : "—"],
    ["Купон, % годовых", bond.couponRate != null ? formatPct1(bond.couponRate, { signed: false, decimals: 2 }) : "—"],
    ["Погашение", bond.maturityDate ? formatDateMsk(bond.maturityDate, true) : "—"],
  ];
  return (
    <div className="flex flex-col gap-2 rounded-[20px] bg-white p-4">
      <h2 className="m-0 text-lg font-bold">Об облигации</h2>
      <p className="m-0 text-sm leading-[1.45]">
        Облигация — это долг: ты даёшь деньги в долг выпустившему её, а он платит купоны и в конце возвращает номинал.
        При покупке к цене добавляется НКД — часть будущего купона, которая уже накопилась у продавца.
      </p>
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-center justify-between gap-3 pt-1 text-sm">
          <span className="text-t2">{label}</span>
          <span className="text-right font-semibold">{value}</span>
        </div>
      ))}
    </div>
  );
}
