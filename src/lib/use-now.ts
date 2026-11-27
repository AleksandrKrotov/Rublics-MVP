"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Текущее время (мс), округлённое вниз до шага stepMs: компонент перерисовывается раз в шаг.
 * На сервере и при гидратации — null (время рисуем только в браузере, чтобы не было расхождений).
 */
export function useNow(stepMs: number): number | null {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const timer = setInterval(onChange, Math.min(stepMs, 1000));
      return () => clearInterval(timer);
    },
    [stepMs],
  );
  return useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / stepMs) * stepMs,
    () => null,
  );
}

/** Момент через seconds секунд от сейчас (мс). */
export function secondsFromNow(seconds: number) {
  return Date.now() + seconds * 1000;
}
