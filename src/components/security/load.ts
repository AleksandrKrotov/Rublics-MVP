import "server-only";
import { notFound } from "next/navigation";
import { getInstrumentView, getMarketView } from "@/lib/market/queries";
import { requireReadyPlayer } from "@/lib/player";
import { safeDecode } from "@/lib/safe-redirect";

/** Общая загрузка экрана бумаги: игрок (первым делом), бумага, состояние биржи. */
export async function loadSecurity(params: Promise<{ secid: string }>) {
  const user = await requireReadyPlayer();
  const { secid } = await params;
  const [view, market] = await Promise.all([getInstrumentView(user.id, safeDecode(secid)), getMarketView()]);
  if (!view) notFound();
  // Форма сделки: во время торгов — при свежих данных; при закрытой бирже — отложенные заявки
  // (исполнятся после открытия). Погашенная облигация — без заявок.
  const canTrade = Boolean(view.quote && !view.matured && (!market.open || !view.quote.stale));
  return { user, view, market, canTrade };
}
export type LoadedSecurity = Awaited<ReturnType<typeof loadSecurity>>;
