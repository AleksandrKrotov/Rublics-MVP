import { Suspense } from "react";
import { redirect } from "next/navigation";
import { loadSecurity } from "@/components/security/load";
import { SecurityShell } from "@/components/security/shell";
import { formatDateMsk, formatPct1, formatRub } from "@/lib/format";
import { asOfText } from "@/lib/market/indicator-values";
import { getSecurityStats } from "@/lib/market/queries";
import { mskDayStart } from "@/lib/market/time";

const STATUS = {
  paid: { text: "Выплачен", bg: "#ececE8", fg: "#000000" },
  approved: { text: "Утверждён", bg: "#dcfce7", fg: "#15803d" },
  recommended: { text: "Рекомендован", bg: "#ede7f5", fg: "#522c80" },
} as const;

async function Dividends({ params }: { params: Promise<{ secid: string }> }) {
  const data = await loadSecurity(params);
  if (data.view.type === "BOND") redirect(`/market/${data.view.secid}/coupons`); // у облигаций — купоны
  const q = data.view.quote;
  const stats = await getSecurityStats(data.view.secid, q ? Number(q.last) : null);
  const list = stats?.dividends ?? [];
  const next = [...list].reverse().find((d) => d.upcoming);

  return (
    <SecurityShell data={data} tab="dividends">
      <div className="grid grid-cols-2 gap-x-4 rounded-[20px] bg-white px-4 pt-4 pb-1">
        {[
          ["Выплачено за 12 мес.", stats && stats.paid12m > 0 ? formatRub(stats.paid12m, { decimals: "auto" }) : "—"],
          ["Дивидендная доходность", stats?.dividendYield != null ? formatPct1(stats.dividendYield, { signed: false }) : "—"],
          ["Ближайшая отсечка", next ? formatDateMsk(mskDayStart(next.recordDate), true) : "не объявлена"],
          ["Данные на", stats?.card ? asOfText(stats.card.fundamentals.asOf) : "—"],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5 pt-1 pb-3">
            <span className="text-[13px] text-t2">{label}</span>
            <span className="text-base font-semibold">{value}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="m-0 mx-1 text-lg font-bold">История выплат</h2>
        {list.length === 0 ? (
          <div className="rounded-[20px] bg-white px-4 py-8 text-center text-sm text-t2">
            {stats && stats.unverifiedDividends > 0
              ? "Данные о выплатах проверяются — скоро появятся"
              : "Компания пока не платила дивиденды"}
          </div>
        ) : (
          <div className="overflow-hidden rounded-[20px] bg-white">
            <div className="grid min-h-10 grid-cols-[1.2fr_1fr_1fr] items-center px-4 py-3 text-[13px] font-medium text-t2 tabular-nums">
              <span>Дата отсечки</span>
              <span>Сумма</span>
              <span className="text-right">Доходность</span>
            </div>
            {list.map((d) => {
              const st = STATUS[d.status];
              return (
                <div
                  key={`${d.recordDate}-${d.amount}`}
                  className="grid min-h-[52px] grid-cols-[1.2fr_1fr_1fr] items-center border-t border-line px-4 py-3 text-[15px] tabular-nums"
                >
                  <div className="flex flex-col items-start">
                    <span className="font-semibold">{asOfText(d.recordDate)}</span>
                    <span
                      className="mt-0.5 inline-flex h-5 items-center rounded-[10px] px-2 text-[11px] font-semibold"
                      style={{ background: d.upcoming && d.status === "paid" ? "#ececE8" : st.bg, color: st.fg }}
                    >
                      {d.upcoming && d.status !== "paid" ? `Ожидается · ${st.text.toLowerCase()}` : st.text}
                    </span>
                  </div>
                  <span>{formatRub(d.amount, { decimals: "auto" })}</span>
                  <span className="text-right font-semibold">
                    {d.yieldPct != null ? formatPct1(d.yieldPct, { signed: false }) : "—"}
                  </span>
                </div>
              );
            })}
          </div>
        )}
        <p className="m-0 mx-1 text-[13px] text-t2">
          Доходность — к цене закрытия перед отсечкой, для будущих выплат — к текущей цене. Дивиденды в игре начисляться
          пока не будут.
        </p>
      </div>
    </SecurityShell>
  );
}

/** Вкладка «Дивиденды»: выплаты из открытых источников (в бесплатном ISS их нет). */
export default function DividendsPage({ params }: PageProps<"/market/[secid]/dividends">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-[20px] bg-white" />}>
      <Dividends params={params} />
    </Suspense>
  );
}
