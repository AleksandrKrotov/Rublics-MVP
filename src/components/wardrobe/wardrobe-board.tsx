"use client";

// Гардероб (макет «13.4»): копилка-цель, образ по слотам, интерьер, «Магазин» / «Инвентарь» и фильтры.
// Лист предмета: покупка («13.6»), не хватает монет («13.7», «Закрепить как цель»), надеть/снять, возврат.
// Все проверки и списания — на сервере (wardrobeAction → src/lib/wardrobe/service.ts).
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { wardrobeAction } from "@/app/(app)/profile/wardrobe/actions";
import { CharacterFigure } from "@/components/character/figure";
import { HousingScene } from "@/components/character/housing";
import { CoinIcon } from "@/components/coin-badge";
import { housing, wardrobe as cfg, type WardrobeItemCode } from "@/config/economy";
import type { Look } from "@/content/character";
import { fitsHousing, housingOf } from "@/content/housing";
import {
  findItem,
  interiorSlots,
  isInteriorSlot,
  isStarter,
  itemGroup,
  itemKindLabel,
  itemName,
  outfitSlots,
  priceOf,
  slotLabel,
  wardrobeItems,
  type InteriorSlot,
  type ItemGroup,
  type WardrobeItem,
} from "@/content/wardrobe";
import { formatInt, plural } from "@/lib/format";
import { canRefund, goalProgress, outfitColors, resolveOutfit, type Outfit } from "@/lib/wardrobe/rules";
import { OfflineHint, useOnline } from "@/components/offline";
import { cn } from "@/lib/utils";

type Owned = { itemCode: string; equipped: boolean; refundableUntil: string | null; pricePaid: number };

const coinsWord = (n: number) => plural(n, ["монета", "монеты", "монет"]);
const ICON_PLUS = "M12 5v14M5 12h14";
const ICON_FLAG = "M5 21V4M5 5h12l-2 4 2 4H5";
const ICON_BAG = "M6 8h12l1 12H5zM9 8V6a3 3 0 016 0v2";
const ICON_COIN = "M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v10M9 10h4.5a1.5 1.5 0 010 3H9";

function Ic({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("ic", className)} width="24" height="24">
      <path d={d} />
    </svg>
  );
}

function CoinPill({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex h-7 flex-none items-center gap-1 rounded-[14px] bg-violet-soft pr-2.5 pl-1.5 text-[13px] font-bold text-violet", className)}>
      <CoinIcon size={16} />
      {formatInt(value)}
    </span>
  );
}

/** Плитка-иконка предмета: в сетке — во всю ширину (size 72), в карточках — квадрат. */
function ItemIcon({ item, size = 72 }: { item: WardrobeItem; size?: number }) {
  const icon = size >= 72 ? 34 : 28;
  return (
    <span
      aria-hidden
      className={cn("flex flex-none items-center justify-center", size >= 72 ? "rounded-[14px]" : "rounded-2xl")}
      style={{ background: item.tile.bg, color: item.tile.fg, height: size, width: size >= 72 ? undefined : size }}
    >
      <svg viewBox="0 0 24 24" className="ic" style={{ width: icon, height: icon }}>
        <path d={item.icon} />
      </svg>
    </span>
  );
}

const wornNow = (outfit: Outfit, item: WardrobeItem) =>
  (isInteriorSlot(item.slot) ? outfit.interior[item.slot] : outfit[item.slot])?.code === item.code;

const time = (iso: string) => new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export function WardrobeBoard({
  look,
  coins,
  stage,
  goal,
  displaced,
  owned,
}: {
  look: Look;
  coins: number;
  stage: number;
  goal: WardrobeItemCode | null;
  displaced: string[];
  owned: Owned[];
}) {
  const [section, setSection] = useState<"shop" | "inventory">("shop");
  const [filter, setFilter] = useState<ItemGroup | null>(null);
  const [open, setOpen] = useState<WardrobeItemCode | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const ownedBy = useMemo(() => new Map(owned.map((o) => [o.itemCode, o])), [owned]);
  const outfit = useMemo(() => resolveOutfit(owned, stage), [owned, stage]);
  const name = (item: WardrobeItem) => itemName(item, look.top);
  const home = housingOf(stage);

  const list = wardrobeItems.filter((item) => {
    if (filter && itemGroup(item) !== filter) return false;
    return section === "shop" ? !isStarter(item.code) && !ownedBy.has(item.code) : isStarter(item.code) || ownedBy.has(item.code);
  });

  const goalItem = goal ? findItem(goal) : undefined;
  const g = goalItem ? goalProgress(coins, priceOf(goalItem.code)) : null;
  const noRoom = interiorSlots.filter((s) => !fitsHousing(s.slot, stage));

  return (
    <div className="mt-4 flex flex-col gap-4" data-testid="wardrobe">
      {goalItem && g && (
        <div className="flex flex-col gap-3 rounded-3xl bg-white p-4" data-testid="wardrobe-goal">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[17px] font-bold">Копилка-цель</span>
            <span className="text-xs text-t2">цель одна</span>
          </div>
          <button type="button" onClick={() => setOpen(goalItem.code)} className="flex items-center gap-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ItemIcon item={goalItem} size={56} />
            <span className="flex flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-bold">{name(goalItem)}</span>
              <span className="text-[13px] text-t2">
                {itemKindLabel(goalItem)} · {formatInt(priceOf(goalItem.code))} {coinsWord(priceOf(goalItem.code))}
              </span>
            </span>
          </button>
          <div className="h-2 overflow-hidden rounded bg-hair" role="progressbar" aria-label="Накоплено на цель" aria-valuenow={g.pct}>
            <i className="block h-full rounded bg-violet" style={{ width: `${g.pct}%` }} />
          </div>
          <div className="flex justify-between text-[13px]">
            <span className="font-semibold" data-testid="goal-progress">
              {formatInt(g.have)} / {formatInt(g.price)}
            </span>
            <span className="text-t2">{g.left > 0 ? `осталось ${formatInt(g.left)}` : "хватает — можно купить"}</span>
          </div>
          {g.left > 0 ? (
            <Link href="/learn" className="flex h-11 items-center justify-center rounded-2xl bg-ink text-[15px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-ring">
              К обучению, чтобы заработать
            </Link>
          ) : (
            <button type="button" onClick={() => setOpen(goalItem.code)} className="flex h-11 items-center justify-center rounded-2xl bg-ink text-[15px] font-semibold text-white">
              Купить за {formatInt(g.price)}
            </button>
          )}
        </div>
      )}

      {displaced.map((code) => {
        const item = findItem(code);
        return item ? <DisplacedCard key={code} item={item} /> : null;
      })}

      <div className="flex items-center justify-between px-1">
        <h2 className="text-xl font-bold">Образ</h2>
        <CoinPill value={coins} className="h-8 text-[15px]" />
      </div>
      <div className="flex gap-2 rounded-3xl bg-white px-3 py-3.5" data-testid="outfit-slots">
        {outfitSlots.map(({ slot, label }) => {
          const item = outfit[slot];
          return (
            <SlotCard
              key={slot}
              label={label}
              item={item ? name(item) : null}
              onClick={() => (item ? setOpen(item.code) : (setSection("shop"), setFilter(slot === "head" || slot === "accessory" ? "accessories" : "clothes")))}
            />
          );
        })}
      </div>

      <div className="flex items-center justify-between px-1">
        <h2 className="text-xl font-bold">Интерьер</h2>
        <span className="text-[13px] text-t2">{home.name}</span>
      </div>
      <div className="flex flex-col gap-2 rounded-3xl bg-white px-3 py-3.5">
        <div className="flex gap-2" data-testid="interior-slots">
          {interiorSlots
            .filter((s) => fitsHousing(s.slot, stage))
            .map(({ slot, label }) => {
              const item = outfit.interior[slot];
              return (
                <SlotCard
                  key={slot}
                  label={label}
                  item={item ? name(item) : null}
                  onClick={() => (item ? setOpen(item.code) : (setSection("shop"), setFilter("interior")))}
                />
              );
            })}
        </div>
        {noRoom.length > 0 && (
          <span className="px-1 text-xs text-t2">
            Здесь нет места: {noRoom.map((s) => s.label.toLowerCase()).join(", ")}. Появится в другом жилье.
          </span>
        )}
      </div>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Разделы гардероба">
        {(
          [
            ["shop", "Магазин"],
            ["inventory", "Инвентарь"],
          ] as const
        ).map(([id, label]) => (
          <Chip key={id} on={section === id} onClick={() => setSection(id)}>
            {label}
          </Chip>
        ))}
        {(
          [
            ["clothes", "Одежда"],
            ["accessories", "Аксессуары"],
            ["interior", "Интерьер"],
          ] as const
        ).map(([id, label]) => (
          <Chip key={id} on={filter === id} onClick={() => setFilter(filter === id ? null : id)}>
            {label}
          </Chip>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="rounded-[20px] bg-white px-4 py-6 text-center text-sm text-t2" data-testid="wardrobe-empty">
          {section === "shop" ? "Здесь всё уже твоё. Загляни в инвентарь." : "Пока пусто. Купленные вещи появятся здесь."}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2" data-testid={`wardrobe-${section}`}>
          {list.map((item) => {
            const price = priceOf(item.code);
            const own = ownedBy.get(item.code);
            const worn = wornNow(outfit, item);
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => setOpen(item.code)}
                data-testid={`item-${item.code}`}
                className="relative flex min-h-[156px] flex-col justify-between gap-2 rounded-[20px] bg-white p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {goal === item.code && (
                  <span className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-violet text-white" aria-label="Закреплено как цель">
                    <Ic d={ICON_FLAG} className="size-3.5" />
                  </span>
                )}
                <ItemIcon item={item} />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm leading-[1.2] font-semibold">{name(item)}</span>
                  <span className="text-xs text-t2">{slotLabel(item.slot)}</span>
                </span>
                <span className="flex items-center justify-between gap-1.5">
                  {section === "shop" ? (
                    <>
                      <CoinPill value={price} className="h-[26px]" />
                      {coins < price && <span className="text-xs text-t2">не хватает {formatInt(price - coins)}</span>}
                    </>
                  ) : worn ? (
                    <span className="text-xs font-semibold text-pos">{isInteriorSlot(item.slot) ? "Стоит дома" : "Надето"}</span>
                  ) : isInteriorSlot(item.slot) && !fitsHousing(item.slot, stage) ? (
                    <span className="text-xs text-t2">Нет места дома</span>
                  ) : (
                    <span className="text-xs text-t2">{own && canRefund({ refundableUntil: own.refundableUntil ? new Date(own.refundableUntil) : null }, new Date(now)) ? `Вернуть до ${time(own.refundableUntil!)}` : "В инвентаре"}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <span className="px-1 text-[13px] leading-[1.4] text-t2">
        Купленный предмет можно вернуть в течение {cfg.refundMinutes} минут. Монеты вернутся на счёт.
      </span>

      {open && (
        <ItemSheet
          key={open}
          item={findItem(open)!}
          name={name(findItem(open)!)}
          look={look}
          coins={coins}
          stage={stage}
          owned={owned}
          own={ownedBy.get(open) ?? null}
          isGoal={goal === open}
          now={now}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex h-9 flex-none items-center rounded-[18px] px-3.5 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring",
        on ? "bg-ink text-white" : "bg-white",
      )}
    >
      {children}
    </button>
  );
}

function SlotCard({ label, item, onClick }: { label: string; item: string | null; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid={`slot-${label}`}>
      <span
        className={cn(
          "flex h-16 w-full items-center justify-center rounded-2xl p-1",
          item ? "border-[1.5px] border-hair bg-white" : "border-[1.5px] border-dashed border-[#d4d4cf] text-t2",
        )}
      >
        {item ? <span className="text-center text-xs leading-[1.2] font-semibold">{item}</span> : <Ic d={ICON_PLUS} className="size-[18px]" />}
      </span>
      <span className="text-[11px] font-medium text-t2">{label}</span>
    </button>
  );
}

function DisplacedCard({ item }: { item: WardrobeItem }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-3 rounded-[20px] bg-white p-4" data-testid="displaced-card">
      <div className="flex items-center gap-3">
        <ItemIcon item={item} size={56} />
        <div className="flex flex-col items-start gap-1">
          <span className="text-[15px] font-bold">{item.name}</span>
          <span className="inline-flex h-[26px] items-center gap-1.5 rounded-[13px] bg-violet-soft px-2.5 text-xs font-bold whitespace-nowrap text-violet">
            <Ic d={ICON_BAG} className="size-3.5" />В инвентаре
          </span>
        </div>
      </div>
      <span className="text-sm leading-[1.45]">В новом жилье для этой вещи нет места. Она осталась в инвентаре, ничего не потеряно.</span>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await wardrobeAction({ action: "dismissDisplaced" });
            router.refresh();
          })
        }
        className="flex h-11 items-center justify-center rounded-2xl bg-page text-[15px] font-semibold disabled:opacity-60"
      >
        Понятно
      </button>
    </div>
  );
}

function ItemSheet({
  item,
  name,
  look,
  coins,
  stage,
  owned,
  own,
  isGoal,
  now,
  onClose,
}: {
  item: WardrobeItem;
  name: string;
  look: Look;
  coins: number;
  stage: number;
  owned: Owned[];
  own: Owned | null;
  isGoal: boolean;
  now: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  const [bought, setBought] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const price = priceOf(item.code);
  const starter = isStarter(item.code);
  const have = starter || own != null;
  const interior = isInteriorSlot(item.slot);
  const room = !isInteriorSlot(item.slot) || fitsHousing(item.slot, stage);
  const outfit = resolveOutfit(owned, stage);
  const worn = wornNow(outfit, item);
  const refundable = own != null && canRefund({ refundableUntil: own.refundableUntil ? new Date(own.refundableUntil) : null }, new Date(now));

  // Предпросмотр: текущий образ, в слоте — этот предмет
  const preview = resolveOutfit([{ itemCode: item.code, equipped: true }, ...owned.filter((o) => findItem(o.itemCode)?.slot !== item.slot)], stage);

  const run = (action: "buy" | "refund" | "equip" | "unequip" | "goal", done: string) =>
    start(async () => {
      const res = await wardrobeAction({ action, code: item.code });
      if (!res.ok) {
        setNote(res.error);
        return;
      }
      if (action === "buy") setBought(true);
      setNote(done);
      router.refresh();
      if (action === "refund" || action === "goal") onClose();
    });

  const short = Math.max(0, price - coins);
  const online = useOnline();
  const btn = "flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold disabled:opacity-60";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" data-testid="item-sheet">
      <button type="button" aria-label="Закрыть" tabIndex={-1} className="absolute inset-0 bg-black/45" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="item-title"
        className="relative flex max-h-[92dvh] w-full max-w-[480px] flex-col items-center gap-3 overflow-y-auto rounded-t-3xl bg-white px-4 pt-3 pb-8 text-center"
      >
        <span className="h-1 w-10 rounded-sm bg-[#d4d4cf]" aria-hidden />
        <div className="flex w-full items-center justify-between gap-3 text-left">
          <div className="flex flex-col gap-0.5">
            <h2 id="item-title" className="text-xl font-bold">
              {name}
            </h2>
            <span className="text-[13px] text-t2">Слот: {slotLabel(item.slot)}</span>
          </div>
          {!have && <CoinPill value={price} className="h-8 text-[15px]" />}
        </div>

        <div className="relative flex h-[196px] w-full items-end justify-center overflow-hidden rounded-[20px] bg-violet-soft">
          {interior ? (
            <HousingScene stage={room ? stage : (housing.stages.find((h) => fitsHousing(item.slot as InteriorSlot, h.stage))?.stage ?? stage)} interior={{ [item.slot]: item.code }} />
          ) : (
            <div className="-mb-1 w-[108px]">
              <CharacterFigure look={look} outfit={outfitColors(preview)} width={108} label={`Предпросмотр: ${name}`} />
            </div>
          )}
          <span className="absolute top-3 left-3 flex h-6 items-center rounded-xl bg-white px-2.5 text-xs font-semibold">Предпросмотр</span>
        </div>

        {interior && !room && (
          <span className="w-full rounded-[14px] bg-page px-3 py-2.5 text-left text-sm">В твоём жилье для этой вещи пока нет места. Купить можно — она подождёт в инвентаре.</span>
        )}

        {!have && !bought ? (
          <>
            <div className="flex w-full items-center justify-between text-sm">
              <span className="text-t2">Твой баланс</span>
              <CoinPill value={coins} />
            </div>
            {short > 0 ? (
              <>
                <div className="flex w-full items-center gap-2.5 rounded-[14px] bg-[#fff1b8] px-3 py-2.5 text-left text-sm font-semibold text-[#5c4400]" data-testid="not-enough">
                  <Ic d={ICON_COIN} className="size-5" />
                  Не хватает {formatInt(short)} {coinsWord(short)}
                </div>
                {isGoal ? (
                  <span className="text-sm font-semibold text-violet">Это твоя копилка-цель</span>
                ) : (
                  <button type="button" disabled={pending} onClick={() => run("goal", "Цель закреплена")} className={cn(btn, "bg-violet text-white")}>
                    <Ic d={ICON_FLAG} className="size-[18px]" />
                    Закрепить как цель
                  </button>
                )}
                <Link href="/learn" className={cn(btn, "bg-page")}>
                  Заработать в обучении
                </Link>
              </>
            ) : (
              <>
                <button type="button" disabled={pending || !online} onClick={() => run("buy", "Куплено! Предмет уже в инвентаре.")} className={cn(btn, "bg-ink text-white")}>
                  Купить за {formatInt(price)}
                </button>
                {!online && <OfflineHint />}
                <span className="text-xs text-t2">Вернуть можно в течение {cfg.refundMinutes} минут</span>
              </>
            )}
          </>
        ) : (
          <>
            {interior && !room ? null : worn ? (
              !starter && (
                <button type="button" disabled={pending} onClick={() => run("unequip", interior ? "Убрано в инвентарь" : "Снято")} className={cn(btn, "bg-page")}>
                  {interior ? "Убрать из жилья" : "Снять"}
                </button>
              )
            ) : (
              <button type="button" disabled={pending} onClick={() => run("equip", interior ? "Стоит дома" : "Надето")} className={cn(btn, "bg-ink text-white")}>
                {interior ? "Поставить дома" : "Надеть"}
              </button>
            )}
            {refundable && own && (
              <button type="button" disabled={pending} onClick={() => run("refund", "Возвращено")} className={cn(btn, "bg-page")}>
                Вернуть и получить {formatInt(own.pricePaid)} {coinsWord(own.pricePaid)}
              </button>
            )}
            {refundable && own?.refundableUntil && <span className="text-xs text-t2">Вернуть можно до {time(own.refundableUntil)}</span>}
          </>
        )}

        {note && (
          <p role="status" className="text-sm font-semibold" data-testid="item-note">
            {note}
          </p>
        )}
        <button ref={closeRef} type="button" onClick={onClose} className={cn(btn, "h-11 text-t2")}>
          {bought ? "Готово" : "Закрыть"}
        </button>
      </div>
    </div>
  );
}
