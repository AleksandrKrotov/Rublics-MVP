"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, Minus, Plus } from "lucide-react";
import { market, orders } from "@/config/economy";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatInt, formatMoney, formatOpensAtFull, formatPct, formatPrice, plural } from "@/lib/format";
import { calcTrade, maxBuyLots } from "@/lib/trading/calc";
import { buyReserve, orderDescription, PRICE_PROBLEM_TEXT, priceProblem, type PendingType } from "@/lib/trading/orders-math";
import { cn } from "@/lib/utils";
import { OfflineHint, useOnline } from "@/components/offline";
import { announceAchievements } from "@/lib/achievement-events";
import { companionSay } from "@/lib/character/companion";

type Side = "BUY" | "SELL";
type Kind = "MARKET" | PendingType;

type Props = {
  secid: string;
  shortName: string;
  instrumentType: string;
  initialSide: Side;
  price: string;
  lotSize: number;
  cash: string;
  /** Бумаги, которые можно продать: в портфеле минус уже стоящие в заявках на продажу. */
  positionQty: number;
  /** НКД на одну облигацию, ₽ (у акций null). */
  accruedPerUnit: string | null;
  /** Идут торги. Нет — доступны только отложенные заявки (исполнятся после открытия). */
  marketOpen: boolean;
  /** Ближайшее открытие торгов по календарю биржи (ISO), если биржа закрыта. */
  opensAt: string | null;
  /** «Сейчас» сервера (ISO) — чтобы «сегодня / завтра» совпадали с расписанием. */
  now: string;
};

type Result = {
  side: Side;
  quantity: number;
  price: string;
  amount: string;
  accrued: string;
  commission: string;
  cashAfter: string;
  positionAfter: number;
};

/** Типы заявок по стороне сделки: стоп на покупку — только покупка; стоп-лосс и тейк-профит — только продажа. */
const KINDS: Record<Side, { id: Kind; label: string }[]> = {
  BUY: [
    { id: "MARKET", label: "Рыночная" },
    { id: "LIMIT", label: "Лимитная" },
    { id: "STOP_BUY", label: "Стоп на покупку" },
  ],
  SELL: [
    { id: "MARKET", label: "Рыночная" },
    { id: "LIMIT", label: "Лимитная" },
    { id: "STOP_LOSS", label: "Стоп-лосс" },
    { id: "TAKE_PROFIT", label: "Тейк-профит" },
  ],
};

const KIND_HINT: Record<Kind, string> = {
  MARKET: "Сделка пройдёт сразу по последней цене биржи.",
  LIMIT: "Исполнится по цене не хуже указанной. Действует до конца дня.",
  STOP_BUY: "Купит по последней цене, когда цена поднимется до уровня или выше.",
  STOP_LOSS: "Продаст по последней цене, если цена упадёт до уровня или ниже — ограничит убыток.",
  TAKE_PROFIT: "Продаст по последней цене, когда цена вырастет до уровня или выше — зафиксирует доход.",
};

const PENDING_PRICE_NOTE = "Заявка исполнится по рыночной цене в момент срабатывания, она может отличаться от указанной.";

const PRICE_RE = /^\d{1,12}([.,]\d{1,6})?$/;
const lotsWord = (n: number) => plural(n, ["лот", "лота", "лотов"]);

/** Предпросмотр сумм — та же формула, что на сервере (src/lib/trading/calc.ts). */
function preview(price: string, lots: number, lotSize: number, side: Side, accruedPerUnit: string | null) {
  const c = calcTrade({ price, lots, lotSize, commissionRate: market.commissionRate, side, accruedPerUnit });
  return {
    quantity: c.quantity,
    amount: c.amount.toNumber(),
    accrued: c.accrued.toNumber(),
    commission: c.commission.toNumber(),
    total: c.total.toNumber(),
  };
}

export function TradeForm(props: Props) {
  const router = useRouter();
  const isBond = props.instrumentType === "BOND";
  const shares = (n: number) =>
    isBond ? plural(n, ["облигация", "облигации", "облигаций"]) : plural(n, ["акция", "акции", "акций"]);
  const [side, setSide] = useState<Side>(props.initialSide);
  // Биржа закрыта — рыночной заявки нет, по умолчанию лимитная
  const [kind, setKind] = useState<Kind>(props.marketOpen ? "MARKET" : "LIMIT");
  const kinds = KINDS[side].filter((k) => props.marketOpen || k.id !== "MARKET");
  const [price, setPrice] = useState(props.price);
  const [levelText, setLevelText] = useState(String(Number(props.price)).replace(".", ","));
  const [placed, setPlaced] = useState<{ kind: PendingType; lots: number; level: string } | null>(null);
  const [lotsText, setLotsText] = useState("1");
  const [confirmKey, setConfirmKey] = useState<string | null>(null); // открыт экран подтверждения
  const [sending, setSending] = useState(false);
  const online = useOnline();
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const cash = Number(props.cash);
  const lots = Number.parseInt(lotsText, 10);
  const lotsValid = Number.isInteger(lots) && lots >= 1 && lots <= market.maxLotsPerOrder;
  const pending = kind !== "MARKET";
  const levelValid = PRICE_RE.test(levelText) && Number(levelText.replace(",", ".")) > 0;
  const level = levelValid ? levelText.replace(",", ".") : null;
  // Сумма — по цене заявки (для отложенной) или по последней цене (для рыночной)
  const calcPrice = pending && level ? level : price;
  const { quantity, amount, accrued, commission, total } = preview(
    calcPrice,
    lotsValid ? lots : 0,
    props.lotSize,
    side,
    props.accruedPerUnit,
  );
  const reserve =
    pending && side === "BUY" && level && lotsValid
      ? buyReserve({ type: kind as PendingType, level, lots, lotSize: props.lotSize, accruedPerUnit: props.accruedPerUnit }).toNumber()
      : null;
  const need = reserve ?? total;

  const maxLots =
    side === "BUY"
      ? maxBuyLots({
          cash: props.cash,
          price: kind === "STOP_BUY" && level ? String(Number(level) * (1 + orders.stopBuyReserveBuffer)) : calcPrice,
          lotSize: props.lotSize,
          commissionRate: market.commissionRate,
          limit: market.maxLotsPerOrder,
          accruedPerUnit: props.accruedPerUnit,
        })
      : Math.floor(props.positionQty / props.lotSize);

  const levelProblem = pending
    ? !level
      ? "Введи цену"
      : (() => {
          const p = priceProblem(kind as PendingType, level, price);
          return p ? PRICE_PROBLEM_TEXT[p] : null;
        })()
    : null;
  const problem = !lotsValid
    ? "Введи целое число лотов"
    : levelProblem
      ? levelProblem
      : side === "BUY" && need > cash
        ? "Не хватает свободных рубликов"
        : side === "SELL" && quantity > props.positionQty
          ? `Столько свободных ${isBond ? "облигаций" : "акций"} нет`
          : null;

  // Помощник: биржа закрыта — при открытии формы; не хватает рубликов — когда сумма перевалила за свободные
  const noMoney = side === "BUY" && lotsValid && !levelProblem && need > cash;
  useEffect(() => {
    if (!props.marketOpen) companionSay("marketClosed");
  }, [props.marketOpen]);
  useEffect(() => {
    if (noMoney) companionSay("noMoney");
  }, [noMoney]);

  async function submit() {
    if (!confirmKey || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          pending
            ? { secid: props.secid, side, type: kind, lots, price: level, clientOrderId: confirmKey }
            : { secid: props.secid, side, lots, clientOrderId: confirmKey, expectedPrice: price },
        ),
      });
      const data = await res.json();
      if (res.ok) {
        if (pending) setPlaced({ kind: kind as PendingType, lots, level: level! });
        else {
          setResult(data);
          companionSay(side === "BUY" ? "buy" : "sell");
        }
        router.refresh();
        announceAchievements();
        return;
      }
      const err = data.error ?? {};
      if (err.code === "INSUFFICIENT_FUNDS") companionSay("noMoney");
      if (err.code === "MARKET_CLOSED") companionSay("marketClosed");
      if (err.code === "PRICE_CHANGED" && err.details?.price) {
        setPrice(err.details.price);
        setConfirmKey(crypto.randomUUID()); // новая цена — новое подтверждение
      }
      setError(err.message ?? "Не получилось выполнить сделку. Попробуй ещё раз.");
    } catch {
      // Сеть оборвалась: ключ тот же — повторное нажатие не создаст вторую сделку
      setError("Нет связи. Нажми «Подтвердить» ещё раз — дважды сделка не пройдёт.");
    } finally {
      setSending(false);
    }
  }

  if (placed) {
    return (
      <div className="space-y-5 rounded-[20px] bg-white p-5 text-center">
        <CheckCircle2 className="mx-auto size-12 text-pos" aria-hidden />
        <div className="space-y-1">
          <p className="text-xl font-semibold">Заявка выставлена</p>
          <p className="text-t2">
            {props.shortName}:{" "}
            {orderDescription(placed.kind, side, formatInt(placed.lots * props.lotSize), formatPrice(placed.level)).toLowerCase()}
          </p>
          <p className="text-sm text-t2">
            Исполнится во время торгов, когда сработает условие.
            {side === "BUY" ? " Рублики на неё уже отложены — их видно в портфеле как «В заявках»." : ""}
          </p>
        </div>
        <div className="grid gap-2">
          <Link
            href="/market/operations/orders"
            className={cn(buttonVariants({ size: "lg" }), "h-[52px] rounded-2xl bg-ink text-base font-bold text-white hover:bg-ink/90")}
          >
            Активные заявки
          </Link>
          <Link href={`/market/${props.secid}`} className={cn(buttonVariants({ variant: "ghost" }), "h-11")}>
            Вернуться к бумаге
          </Link>
        </div>
      </div>
    );
  }

  if (result) {
    const bought = result.side === "BUY";
    return (
      <div className="space-y-5 rounded-[20px] bg-white p-5 text-center">
        <CheckCircle2 className="mx-auto size-12 text-pos" aria-hidden />
        <div className="space-y-1">
          <p className="text-xl font-semibold">{bought ? "Покупка совершена!" : "Продажа совершена!"}</p>
          <p className="text-t2">
            {bought ? "Куплено" : "Продано"} {formatInt(result.quantity)} {shares(result.quantity)} {props.shortName} по{" "}
            {formatPrice(result.price)}
          </p>
        </div>
        <dl className="space-y-1 text-left text-sm">
          <Row label="Сумма сделки" value={formatMoney(result.amount)} />
          {Number(result.accrued) > 0 && <Row label="НКД" value={formatMoney(result.accrued)} />}
          <Row label="Комиссия" value={formatMoney(result.commission)} />
          <Row label="Свободно рубликов" value={formatMoney(result.cashAfter)} />
          <Row label="В портфеле" value={`${formatInt(result.positionAfter)} ${shares(result.positionAfter)}`} />
        </dl>
        <div className="grid gap-2">
          <Link href="/market" className={cn(buttonVariants({ size: "lg" }), "h-[52px] rounded-2xl bg-ink text-base font-bold text-white hover:bg-ink/90")}>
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
      {!props.marketOpen && (
        <div role="status" className="flex items-start gap-2 rounded-[20px] bg-white px-4 py-3 text-sm">
          <Clock className="mt-0.5 size-4 shrink-0 text-t2" aria-hidden />
          <p className="m-0">
            <span className="font-semibold">Биржа сейчас закрыта.</span> Заявка исполнится после открытия торгов.
            {props.opensAt ? ` Торги откроются ${formatOpensAtFull(new Date(props.opensAt), new Date(props.now))}.` : ""}
          </p>
        </div>
      )}
      <div role="tablist" aria-label="Тип сделки" className="grid grid-cols-2 rounded-xl bg-hair p-0.5">
        {(["BUY", "SELL"] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={side === s}
            disabled={confirmKey != null}
            onClick={() => {
              setSide(s);
              setKind(props.marketOpen ? "MARKET" : "LIMIT");
              setError(null);
            }}
            className={cn(
              "h-9 rounded-[10px] text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
              side === s ? "bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,.1)]" : "text-t2",
            )}
          >
            {s === "BUY" ? "Покупка" : "Продажа"}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <div role="radiogroup" aria-label="Тип заявки" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {kinds.map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={kind === k.id}
              disabled={confirmKey != null}
              onClick={() => {
                setKind(k.id);
                setError(null);
              }}
              className={cn(
                "h-9 shrink-0 rounded-full px-4 text-sm font-semibold whitespace-nowrap disabled:opacity-60",
                kind === k.id ? "bg-ink text-white" : "bg-white text-ink",
              )}
            >
              {k.label}
            </button>
          ))}
        </div>
        <p className="m-0 text-sm text-t2">{KIND_HINT[kind]}</p>
      </div>

      {pending && (
        <div className="space-y-2">
          <label htmlFor="level" className="text-sm font-medium">
            {kind === "LIMIT" ? `Цена за ${isBond ? "облигацию" : "акцию"}, ₽` : "Цена срабатывания, ₽"}
          </label>
          <Input
            id="level"
            inputMode="decimal"
            value={levelText}
            disabled={confirmKey != null}
            onChange={(e) => setLevelText(e.target.value.replace(/[^\d.,]/g, "").slice(0, 19))}
            className="h-12 text-center text-lg font-semibold"
            aria-describedby="level-hint"
          />
          <p id="level-hint" className="m-0 text-sm text-t2">
            {props.marketOpen ? "Сейчас" : "Последняя цена"}: {formatPrice(price)}
          </p>
          <p className="m-0 text-sm text-t2">{PENDING_PRICE_NOTE}</p>
        </div>
      )}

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
        <div id="lots-hint" className="flex items-center justify-between text-sm text-t2">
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

      <dl className="space-y-1.5 rounded-[20px] bg-white p-4 text-sm">
        <Row label={`${pending ? "Цена заявки" : "Цена"} за ${isBond ? "облигацию" : "акцию"}`} value={formatPrice(calcPrice)} />
        <Row label={`${isBond ? "Облигаций" : "Акций"} в сделке`} value={formatInt(quantity)} />
        <Row label="Сумма" value={formatMoney(amount)} />
        {accrued > 0 && <Row label="НКД" value={formatMoney(accrued)} />}
        <Row label={`Комиссия ${formatPct(market.commissionRate * 100, { signed: false })}`} value={formatMoney(commission)} />
        <div className="border-t border-line pt-1.5">
          <Row
            label={reserve != null ? "Отложится в заявку" : side === "BUY" ? (pending ? "Спишется примерно" : "Спишется") : pending ? "Получишь примерно" : "Получишь"}
            value={formatMoney(need)}
            strong
          />
        </div>
      </dl>
      {kind === "STOP_BUY" && (
        <p className="-mt-3 text-sm text-t2">
          Резерв — с запасом {orders.stopBuyReserveBuffer * 100}%: цена в момент исполнения может оказаться выше уровня. Остаток вернётся.
        </p>
      )}

      <p className="text-sm text-t2">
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
          className={cn(
            "h-[52px] w-full rounded-2xl text-base font-bold",
            side === "BUY" ? "bg-buy text-ink hover:bg-buy/90" : "bg-neg text-white hover:bg-neg/90",
          )}
          disabled={problem != null || !online}
          onClick={() => {
            setError(null);
            setConfirmKey(crypto.randomUUID());
          }}
        >
          {pending ? "Выставить заявку" : side === "BUY" ? "Купить" : "Продать"}
        </Button>
      ) : null}
      {!online && <OfflineHint />}
      {confirmKey == null ? null : (
        <div className="space-y-3 rounded-[20px] bg-white p-4 ring-2 ring-ink/10" role="group" aria-label="Подтверждение">
          {pending ? (
            <>
              <p className="font-medium">
                {props.shortName}: {orderDescription(kind as PendingType, side, formatInt(quantity), formatPrice(level ?? price)).toLowerCase()}?
              </p>
              <p className="text-sm text-t2">
                {side === "BUY"
                  ? `Сейчас отложится ${formatMoney(need)}. Удалишь заявку — рублики вернутся.`
                  : `${formatInt(quantity)} ${shares(quantity)} будут зарезервированы под заявку.`}{" "}
                Исполнение — по последней цене биржи во время торгов.
              </p>
            </>
          ) : (
            <>
              <p className="font-medium">
                {side === "BUY" ? "Купить" : "Продать"} {formatInt(lots)} {lotsWord(lots)} ({formatInt(quantity)} {shares(quantity)}){" "}
                {props.shortName} по {formatPrice(price)}?
              </p>
              <p className="text-sm text-t2">
                {side === "BUY" ? "Спишется" : "Получишь"} {formatMoney(total)} с учётом {accrued > 0 ? "НКД и " : ""}комиссии.
                Сделка пройдёт по последней цене биржи.
              </p>
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-11"
              disabled={sending}
              onClick={() => {
                setConfirmKey(null);
                setError(null);
              }}
            >
              Отмена
            </Button>
            <Button className="h-11" disabled={sending || problem != null || !online} onClick={() => void submit()}>
              {sending ? "Отправляем…" : "Подтвердить"}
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
      <dt className="text-t2">{label}</dt>
      <dd className={cn("text-right", strong && "font-semibold text-foreground")}>{value}</dd>
    </div>
  );
}
