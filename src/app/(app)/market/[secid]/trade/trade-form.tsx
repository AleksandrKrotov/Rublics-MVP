"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Minus, Plus } from "lucide-react";
import { market } from "@/config/economy";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatInt, formatMoney, formatPct, formatPrice, plural } from "@/lib/format";
import { calcTrade, maxBuyLots } from "@/lib/trading/calc";
import { cn } from "@/lib/utils";

type Side = "BUY" | "SELL";

type Props = {
  secid: string;
  shortName: string;
  initialSide: Side;
  price: string;
  lotSize: number;
  cash: string;
  positionQty: number;
};

type Result = {
  side: Side;
  quantity: number;
  price: string;
  amount: string;
  commission: string;
  cashAfter: string;
  positionAfter: number;
};

const shares = (n: number) => plural(n, ["акция", "акции", "акций"]);
const lotsWord = (n: number) => plural(n, ["лот", "лота", "лотов"]);

/** Предпросмотр сумм — та же формула, что на сервере (src/lib/trading/calc.ts). */
function preview(price: string, lots: number, lotSize: number, side: Side) {
  const c = calcTrade({ price, lots, lotSize, commissionRate: market.commissionRate, side });
  return {
    quantity: c.quantity,
    amount: c.amount.toNumber(),
    commission: c.commission.toNumber(),
    total: c.total.toNumber(),
  };
}

export function TradeForm(props: Props) {
  const router = useRouter();
  const [side, setSide] = useState<Side>(props.initialSide);
  const [price, setPrice] = useState(props.price);
  const [lotsText, setLotsText] = useState("1");
  const [confirmKey, setConfirmKey] = useState<string | null>(null); // открыт экран подтверждения
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const cash = Number(props.cash);
  const lots = Number.parseInt(lotsText, 10);
  const lotsValid = Number.isInteger(lots) && lots >= 1 && lots <= market.maxLotsPerOrder;
  const { quantity, amount, commission, total } = preview(price, lotsValid ? lots : 0, props.lotSize, side);

  const maxLots =
    side === "BUY"
      ? maxBuyLots({
          cash: props.cash,
          price,
          lotSize: props.lotSize,
          commissionRate: market.commissionRate,
          limit: market.maxLotsPerOrder,
        })
      : Math.floor(props.positionQty / props.lotSize);

  const problem = !lotsValid
    ? "Введи целое число лотов"
    : side === "BUY" && total > cash
      ? "Не хватает рубликов"
      : side === "SELL" && quantity > props.positionQty
        ? "Столько акций в портфеле нет"
        : null;

  async function submit() {
    if (!confirmKey || pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secid: props.secid, side, lots, clientOrderId: confirmKey, expectedPrice: price }),
      });
      const data = await res.json();
      if (res.ok) {
        setResult(data);
        router.refresh();
        return;
      }
      const err = data.error ?? {};
      if (err.code === "PRICE_CHANGED" && err.details?.price) {
        setPrice(err.details.price);
        setConfirmKey(crypto.randomUUID()); // новая цена — новое подтверждение
      }
      setError(err.message ?? "Не получилось выполнить сделку. Попробуй ещё раз.");
    } catch {
      // Сеть оборвалась: ключ тот же — повторное нажатие не создаст вторую сделку
      setError("Нет связи. Нажми «Подтвердить» ещё раз — дважды сделка не пройдёт.");
    } finally {
      setPending(false);
    }
  }

  if (result) {
    const bought = result.side === "BUY";
    return (
      <div className="space-y-5 rounded-2xl border border-border bg-card p-5 text-center">
        <CheckCircle2 className="mx-auto size-12 text-gain" aria-hidden />
        <div className="space-y-1">
          <p className="text-xl font-semibold">{bought ? "Покупка совершена!" : "Продажа совершена!"}</p>
          <p className="text-muted-foreground">
            {bought ? "Куплено" : "Продано"} {formatInt(result.quantity)} {shares(result.quantity)} {props.shortName} по{" "}
            {formatPrice(result.price)}
          </p>
        </div>
        <dl className="space-y-1 text-left text-sm">
          <Row label="Сумма сделки" value={formatMoney(result.amount)} />
          <Row label="Комиссия" value={formatMoney(result.commission)} />
          <Row label="Свободно рубликов" value={formatMoney(result.cashAfter)} />
          <Row label="В портфеле" value={`${formatInt(result.positionAfter)} ${shares(result.positionAfter)}`} />
        </dl>
        <div className="grid gap-2">
          <Link href="/market/portfolio" className={cn(buttonVariants({ size: "lg" }), "h-12 text-base")}>
            Посмотреть портфель
          </Link>
          <Link href={`/market/${props.secid}`} className={cn(buttonVariants({ variant: "ghost" }), "h-11")}>
            Вернуться к бумаге
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Тип сделки" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
        {(["BUY", "SELL"] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={side === s}
            disabled={confirmKey != null}
            onClick={() => {
              setSide(s);
              setError(null);
            }}
            className={cn(
              "rounded-lg py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
              side === s ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {s === "BUY" ? "Покупка" : "Продажа"}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <label htmlFor="lots" className="text-sm font-medium">
          Количество лотов
        </label>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="size-12 shrink-0"
            aria-label="Меньше"
            disabled={confirmKey != null || !lotsValid || lots <= 1}
            onClick={() => setLotsText(String(Math.max(1, lots - 1)))}
          >
            <Minus className="size-5" />
          </Button>
          <Input
            id="lots"
            inputMode="numeric"
            value={lotsText}
            disabled={confirmKey != null}
            onChange={(e) => setLotsText(e.target.value.replace(/\D/g, "").slice(0, 6))}
            className="h-12 text-center text-lg font-semibold"
            aria-describedby="lots-hint"
          />
          <Button
            type="button"
            variant="outline"
            className="size-12 shrink-0"
            aria-label="Больше"
            disabled={confirmKey != null || (lotsValid && lots >= market.maxLotsPerOrder)}
            onClick={() => setLotsText(String(lotsValid ? lots + 1 : 1))}
          >
            <Plus className="size-5" />
          </Button>
        </div>
        <div id="lots-hint" className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            1 лот = {formatInt(props.lotSize)} {shares(props.lotSize)}
          </span>
          {maxLots > 0 && confirmKey == null && (
            <button
              type="button"
              className="font-medium text-primary underline-offset-2 hover:underline"
              onClick={() => setLotsText(String(Math.min(maxLots, market.maxLotsPerOrder)))}
            >
              Максимум: {formatInt(maxLots)}
            </button>
          )}
        </div>
      </div>

      <dl className="space-y-1.5 rounded-2xl border border-border bg-card p-4 text-sm">
        <Row label="Цена за акцию" value={formatPrice(price)} />
        <Row label="Акций в сделке" value={formatInt(quantity)} />
        <Row label="Сумма" value={formatMoney(amount)} />
        <Row label={`Комиссия ${formatPct(market.commissionRate * 100, { signed: false })}`} value={formatMoney(commission)} />
        <div className="border-t border-border pt-1.5">
          <Row label={side === "BUY" ? "Спишется" : "Получишь"} value={formatMoney(total)} strong />
        </div>
      </dl>

      <p className="text-sm text-muted-foreground">
        {side === "BUY"
          ? `Свободно: ${formatMoney(cash)}`
          : `В портфеле: ${formatInt(props.positionQty)} ${shares(props.positionQty)}`}
      </p>

      {problem && lotsText !== "" && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}

      {confirmKey == null ? (
        <Button
          size="lg"
          className="h-12 w-full text-base"
          disabled={problem != null}
          onClick={() => {
            setError(null);
            setConfirmKey(crypto.randomUUID());
          }}
        >
          {side === "BUY" ? "Купить" : "Продать"}
        </Button>
      ) : (
        <div className="space-y-3 rounded-2xl border-2 border-primary/40 bg-primary/5 p-4" role="group" aria-label="Подтверждение">
          <p className="font-medium">
            {side === "BUY" ? "Купить" : "Продать"} {formatInt(lots)} {lotsWord(lots)} ({formatInt(quantity)} {shares(quantity)}){" "}
            {props.shortName} по {formatPrice(price)}?
          </p>
          <p className="text-sm text-muted-foreground">
            {side === "BUY" ? "Спишется" : "Получишь"} {formatMoney(total)} с учётом комиссии. Сделка пройдёт по
            последней цене биржи.
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-11"
              disabled={pending}
              onClick={() => {
                setConfirmKey(null);
                setError(null);
              }}
            >
              Отмена
            </Button>
            <Button className="h-11" disabled={pending || problem != null} onClick={() => void submit()}>
              {pending ? "Отправляем…" : "Подтвердить"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("text-right", strong && "font-semibold text-foreground")}>{value}</dd>
    </div>
  );
}
