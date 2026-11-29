"use client";

// Состояние «Нет сети» (макет «16 · Состояния экрана»): плашка «Нет связи. Показаны последние данные от ЧЧ:ММ»,
// кнопки покупки и сделок неактивны с подписью «Недоступно без сети». Данные на экране не прячем.
import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { WifiOff } from "lucide-react";
import { formatTimeMsk } from "@/lib/format";
import { cn } from "@/lib/utils";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Есть ли сеть (navigator.onLine). На сервере и до гидрации — «есть». */
export function useOnline() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

export const OFFLINE_HINT = "Недоступно без сети";

/** Когда экран последний раз получил данные с сервера (загрузка или переход при сети). */
let loadedAt: Date | null = null;

/** Плашка вверху разделов. Время — когда экран последний раз получил данные (загрузка или переход при сети). */
export function OfflineBanner() {
  const online = useOnline();
  const pathname = usePathname();
  useEffect(() => {
    // Переход при сети = свежие данные с сервера; без сети время не двигаем
    if (navigator.onLine) loadedAt = new Date();
  }, [pathname, online]);

  if (online) return null;
  return (
    <div
      role="status"
      data-testid="offline-banner"
      className="fixed inset-x-0 top-0 z-50 mx-auto flex max-w-md items-center gap-2 bg-ink px-4 pt-[max(10px,env(safe-area-inset-top))] pb-2.5 text-[13px] font-medium text-white"
    >
      <WifiOff className="size-4 flex-none" aria-hidden />
      <span>Нет связи.{loadedAt ? ` Показаны последние данные от ${formatTimeMsk(loadedAt)}` : " Показаны последние данные"}</span>
    </div>
  );
}

/** Подпись под неактивной кнопкой. */
export function OfflineHint({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center justify-center gap-1.5 text-xs text-t2", className)} data-testid="offline-hint">
      <WifiOff className="size-3.5" aria-hidden />
      {OFFLINE_HINT}
    </span>
  );
}

/** Без сети показывает offline вместо children (для серверных экранов: ссылки «Купить / Продать»). */
export function OnlineOnly({ children, offline }: { children: React.ReactNode; offline: React.ReactNode }) {
  return useOnline() ? children : offline;
}
