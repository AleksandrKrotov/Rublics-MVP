// Плашка «нет данных биржи» (макет «16 · Состояния экрана»): ISS не отвечает или данные устарели.
// Цены не скрываем — показываем последние сохранённые и время, когда биржа ответила в последний раз.
import { AlertTriangle } from "lucide-react";
import { formatUpdatedAt } from "@/lib/format";
import { cn } from "@/lib/utils";

export function StaleDataNotice({ syncedAt, className }: { syncedAt: string | Date | null | undefined; className?: string }) {
  const at = syncedAt ? new Date(syncedAt) : null;
  return (
    <div role="status" data-testid="stale-notice" className={cn("flex items-start gap-2.5 rounded-2xl bg-[#fff1b8] px-3.5 py-3 text-[13px] leading-snug text-[#5c4400]", className)}>
      <AlertTriangle className="mt-px size-4 flex-none" aria-hidden />
      <p>
        <span className="font-semibold">Данные биржи задерживаются.</span>{" "}
        {at ? `Цены — на ${formatUpdatedAt(at)}.` : "Свежих цен пока нет."} Как только биржа ответит, мы обновим данные.
      </p>
    </div>
  );
}
