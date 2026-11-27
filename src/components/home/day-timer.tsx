"use client";

// Сколько осталось до конца дня по Москве, чтобы продлить серию: «7 ч 46 мин». Обновляется раз в минуту.

import { formatTimeLeft, msLeftInMskDay } from "@/lib/learning/streak-week";
import { useNow } from "@/lib/use-now";

export function DayTimer({ today }: { today: string }) {
  // До гидратации время не рисуем, чтобы сервер и браузер не разошлись
  const now = useNow(60_000);
  const left = now != null ? formatTimeLeft(msLeftInMskDay(today, new Date(now))) : "";
  return (
    <span data-testid="streak-timer" aria-label={left ? `До конца дня ${left}` : undefined} className="tabular-nums">
      {left}
    </span>
  );
}
