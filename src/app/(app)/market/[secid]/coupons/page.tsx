import { Suspense } from "react";
import { redirect } from "next/navigation";
import { loadSecurity } from "@/components/security/load";
import { SecurityShell } from "@/components/security/shell";
import { formatDateMsk, formatDateNumeric, formatInt, formatPct1, formatRub } from "@/lib/format";
import { getCouponSchedule } from "@/lib/trading/queries";
import { cn } from "@/lib/utils";

const STATUS = {
  ahead: { text: "Ожидается", bg: "#ececE8", fg: "#000000" },
  mine: { text: "Выплачен тебе", bg: "#dcfce7", fg: "#15803d" },
  paid: { text: "Выплачен", bg: "#ececE8", fg: "#000000" },
} as const;

const KIND = { COUPON: "", AMORTIZATION: "Часть номинала", REDEMPTION: "Погашение" } as const;

function periodText(days: number | null) {
  if (days == null) return null;
  if (days >= 170 && days <= 195) return "раз в полгода";
  if (days >= 85 && days <= 95) return "раз в квартал";
  if (days >= 28 && days <= 32) return "раз в месяц";
  if (days >= 355 && days <= 370) return "раз в год";
  return `раз в ${formatInt(days)} дн.`;
}

async function Coupons({ params }: { params: Promise<{ secid: string }> }) {
  const data = await loadSecurity(params);
  if (data.view.type !== "BOND") redirect(`/market/${data.view.secid}/dividends`);
  // Только свои начисления: id игрока — из сессии (loadSecurity → requireReadyPlayer)
  const s = await getCouponSchedule(data.user.id, data.view.secid);
  const bond = data.view.bond;

  return (
    <SecurityShell data={data} tab="coupons">
      {!s || s.total === 0 ? (
        <div className="flex flex-col gap-1.5 rounded-[20px] bg-white px-4 py-8 text-center">
          <span className="text-[17px] font-bold">График выплат загружается</span>
          <span className="text-sm text-t2">Расписание купонов приходит с биржи раз в сутки</span>
        </div>
      ) : (
        <div className="flex flex-col gap-3.5 rounded-[20px] bg-white p-4">
          <div className="flex items-end justify-between">
            <div className="flex flex-col gap-0.5">
              <span className="text-[13px] text-t2">Выплачено купонов</span>
              <span className="text-[28px] leading-[1.1] font-bold">
                {formatInt(s.paid)} <span className="text-[17px] font-semibold text-t2">из {formatInt(s.total)}</span>
              </span>
            </div>
            <div className="flex flex-col items-end gap-0.5">
              <span className="text-[13px] text-t2">Тебе выплачено</span>
              <span className={cn("text-xl font-bold", s.receivedTotal > 0 && "text-pos")}>
                {formatRub(s.receivedTotal, { decimals: "auto", signed: s.receivedTotal > 0 })}
              </span>
            </div>
          </div>
          <div
            className="grid gap-[3px]"
            style={{ gridTemplateColumns: `repeat(${Math.min(20, Math.max(s.cells.length, 1))}, minmax(0, 1fr))` }}
            role="img"
            aria-label={`Выплачено ${s.paid} из ${s.total} купонов, из них тебе — ${s.cells.filter((c) => c === "mine").length}`}
          >
            {s.cells.map((c, i) => (
              <div
                key={i}
                className="aspect-square rounded-[3px]"
                style={
                  c === "mine"
                    ? { background: "#22c55e" }
                    : c === "paid"
                      ? { background: "#cfcfca" }
                      : { background: "#fff", border: "1.5px solid #cfcfca" }
                }
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-[13px] text-t2">
            <Legend style={{ background: "#22c55e" }}>Выплачены тебе</Legend>
            <Legend style={{ background: "#cfcfca" }}>Выплачены ранее</Legend>
            <Legend style={{ background: "#fff", border: "1.5px solid #cfcfca" }}>Впереди</Legend>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-x-4 rounded-[20px] bg-white px-4 pt-4 pb-1">
        {[
          [
            "Купон",
            s?.couponAmount
              ? `${formatRub(s.couponAmount, { decimals: "auto" })}${periodText(s.periodDays) ? ` · ${periodText(s.periodDays)}` : ""}`
              : "—",
          ],
          ["Ближайшая выплата", s?.nextPayDate ? formatDateMsk(s.nextPayDate, true) : "—"],
          ["Погашение", bond?.maturityDate ? formatDateMsk(bond.maturityDate, true) : "—"],
          ["Номинал", bond?.faceValue ? formatRub(bond.faceValue, { decimals: "auto" }) : "—"],
          ["НКД", bond?.accruedInterest ? formatRub(bond.accruedInterest) : "—"],
          ["Купон, % годовых", bond?.couponRate != null ? formatPct1(bond.couponRate, { signed: false, decimals: 2 }) : "—"],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5 pt-1 pb-3">
            <span className="text-[13px] text-t2">{label}</span>
            <span className="text-base font-semibold">{value}</span>
          </div>
        ))}
      </div>
      <p className="-mt-2 mx-1 text-[13px] text-t2">
        НКД — накопленный купонный доход: при покупке ты платишь его продавцу, а в день выплаты получаешь купон целиком.
      </p>

      {s && s.rows.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="m-0 mx-1 text-lg font-bold">График выплат</h2>
          <div className="overflow-hidden rounded-[20px] bg-white">
            <div className="grid min-h-10 grid-cols-[1.3fr_1fr_0.8fr] items-center gap-2 px-4 text-[13px] font-medium text-t2">
              <span>Дата</span>
              <span>Сумма</span>
              <span className="text-right">Доход</span>
            </div>
            {s.rows.map((r) => (
              <div key={r.id} className="grid grid-cols-[1.3fr_1fr_0.8fr] items-center gap-2 border-t border-line px-4 py-3 text-[15px]">
                <div className="flex flex-col items-start gap-1">
                  <span className="font-semibold">{formatDateNumeric(r.date)}</span>
                  <span
                    className="inline-flex h-5 items-center rounded-[10px] px-2 text-[11px] font-bold"
                    style={{ background: STATUS[r.status].bg, color: STATUS[r.status].fg }}
                  >
                    {KIND[r.type as keyof typeof KIND] || STATUS[r.status].text}
                  </span>
                </div>
                <span>{formatRub(r.amount)}</span>
                <span className="text-right font-semibold">
                  {r.pct != null ? formatPct1(r.pct, { signed: false, decimals: 2 }) : "—"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </SecurityShell>
  );
}

function Legend({ style, children }: { style: React.CSSProperties; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <i aria-hidden className="inline-block size-2.5 rounded-[3px]" style={style} />
      {children}
    </span>
  );
}

/** «2.3 · Бумага — Купоны»: график выплат облигации, сколько выплачено и сколько получил игрок. */
export default function CouponsPage({ params }: PageProps<"/market/[secid]/coupons">) {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded-[20px] bg-white" />}>
      <Coupons params={params} />
    </Suspense>
  );
}
