// Расписание выплат облигаций из ISS bondization (бесплатно): купоны с датой фиксации (recorddate),
// амортизация и погашение. → InstrumentPayout (уникально: бумага + тип + дата фиксации).
// Погашение — последняя по дате выплата номинала: у амортизируемых ОФЗ ISS помечает и её как "amortization".
// У амортизаций в ISS нет recorddate: берём дату фиксации купона в тот же день, а если купона нет — день до выплаты.
// Всё, что пришло от ISS, проверяется: кривая дата или сумма — строка отбрасывается.

import { bonds } from "@/config/economy";
import type { Db } from "@/lib/db-client";
import { issGet, rows } from "@/lib/market/moex";
import { addDays, mskDayStart } from "@/lib/market/time";

const ISS = "https://iss.moex.com/iss";
const STATE_KEY = "bond_schedule_synced_at";

export type ScheduleRow = {
  type: "COUPON" | "AMORTIZATION" | "REDEMPTION";
  /** День фиксации и день выплаты, YYYY-MM-DD (МСК). */
  recordDay: string;
  payDay: string;
  /** На одну облигацию, ₽. */
  amount: number;
};

const day = (v: unknown) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && v !== "0000-00-00" && !Number.isNaN(Date.parse(v)) ? v : null;
const money = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

/** Разбор ответа bondization (страница или склейка страниц). Купон без суммы (ещё не объявлен) — пропускаем. */
export function parseBondization(json: Record<string, unknown>): { rows: ScheduleRow[]; skipped: number } {
  const out: ScheduleRow[] = [];
  let skipped = 0;
  const couponRecord = new Map<string, string>();
  for (const c of rows(json.coupons)) {
    const payDay = day(c.coupondate);
    const recordDay = day(c.recorddate);
    if (payDay && recordDay) couponRecord.set(payDay, recordDay);
    const amount = money(c.value_rub) ?? money(c.value);
    if (!payDay || !recordDay || amount == null || recordDay > payDay) {
      if (payDay && amount == null) continue; // будущий купон без суммы — не ошибка
      skipped++;
      continue;
    }
    out.push({ type: "COUPON", recordDay, payDay, amount });
  }
  const principal: ScheduleRow[] = [];
  for (const a of rows(json.amortizations)) {
    const payDay = day(a.amortdate);
    const amount = money(a.value_rub) ?? money(a.value);
    if (!payDay || amount == null) {
      skipped++;
      continue;
    }
    principal.push({ type: "AMORTIZATION", recordDay: couponRecord.get(payDay) ?? addDays(payDay, -1), payDay, amount });
  }
  // Последняя выплата номинала закрывает позицию — это погашение
  principal.sort((x, y) => x.payDay.localeCompare(y.payDay));
  if (principal.length) principal[principal.length - 1].type = "REDEMPTION";
  return { rows: [...out, ...principal], skipped };
}

/** Всё расписание бумаги: ISS отдаёт до 100 строк на страницу — листаем через start. */
export async function fetchBondization(secid: string): Promise<{ rows: ScheduleRow[]; skipped: number }> {
  const coupons: unknown[][] = [];
  const amortizations: unknown[][] = [];
  let cCols: string[] = [];
  let aCols: string[] = [];
  for (let page = 0, start = 0; page < bonds.maxSchedulePages; page++) {
    const json = await issGet(
      `${ISS}/securities/${encodeURIComponent(secid)}/bondization.json?iss.meta=off&iss.only=coupons,amortizations&limit=100&start=${start}`,
    );
    const c = json.coupons as { columns?: string[]; data?: unknown[][] } | undefined;
    const a = json.amortizations as { columns?: string[]; data?: unknown[][] } | undefined;
    const cn = c?.data?.length ?? 0;
    const an = a?.data?.length ?? 0;
    if (c?.columns) cCols = c.columns;
    if (a?.columns) aCols = a.columns;
    coupons.push(...(c?.data ?? []));
    amortizations.push(...(a?.data ?? []));
    if (cn < 100 && an < 100) break;
    start += 100;
  }
  return parseBondization({
    coupons: { columns: cCols, data: coupons },
    amortizations: { columns: aCols, data: amortizations },
  });
}

/**
 * Обновить расписания всех активных облигаций — не чаще bonds.scheduleRefreshHours (метка в AppState).
 * Уже начисленные выплаты (paidAt) не трогаем. Сбой по одной бумаге не мешает остальным.
 */
export async function syncBondSchedules(db: Db, now = new Date(), log: (...a: unknown[]) => void = console.log) {
  const state = await db.appState.findUnique({ where: { key: STATE_KEY } });
  const last = typeof state?.value === "string" ? Date.parse(state.value) : NaN;
  if (Number.isFinite(last) && now.getTime() - last < bonds.scheduleRefreshHours * 60 * 60_000) return;

  const list = await db.instrument.findMany({ where: { isActive: true, type: "BOND" }, select: { id: true, secid: true } });
  let ok = 0;
  for (const inst of list) {
    try {
      const { rows: schedule, skipped } = await fetchBondization(inst.secid);
      if (schedule.length === 0) throw new Error("пустое расписание — оставляем прежнее");
      // Неначисленные выплаты, которых больше нет в ISS (перенос, пересчёт), убираем — иначе начислили бы дважды
      const fresh = schedule.map((r) => `${r.type}|${mskDayStart(r.recordDay).toISOString()}`);
      const stale = await db.instrumentPayout.findMany({
        where: { instrumentId: inst.id, paidAt: null, type: { not: "DIVIDEND" } },
        select: { id: true, type: true, recordDate: true },
      });
      const gone = stale.filter((p) => !fresh.includes(`${p.type}|${p.recordDate.toISOString()}`)).map((p) => p.id);
      if (gone.length) await db.instrumentPayout.deleteMany({ where: { id: { in: gone } } });
      for (const r of schedule) {
        const key = { instrumentId: inst.id, type: r.type, recordDate: mskDayStart(r.recordDay) };
        const existing = await db.instrumentPayout.findUnique({
          where: { instrumentId_type_recordDate: key },
          select: { paidAt: true },
        });
        if (existing?.paidAt) continue;
        const data = { payDate: mskDayStart(r.payDay), amountPerUnit: r.amount };
        await db.instrumentPayout.upsert({
          where: { instrumentId_type_recordDate: key },
          create: { ...key, ...data },
          update: data,
        });
      }
      ok++;
      if (skipped) log(`выплаты ${inst.secid}: отброшено битых строк ${skipped}`);
    } catch (e) {
      log(`выплаты ${inst.secid}: ${e instanceof Error ? e.message : e}`);
    }
  }
  // Метку ставим, только если получилось хоть что-то: при недоступном ISS повторим на следующей проверке
  if (ok > 0 || list.length === 0) {
    await db.appState.upsert({
      where: { key: STATE_KEY },
      create: { key: STATE_KEY, value: now.toISOString() },
      update: { value: now.toISOString() },
    });
  }
  log(`расписания облигаций: ${ok}/${list.length}`);
}
