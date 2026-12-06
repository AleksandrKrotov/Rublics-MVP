"use client";

import { useEffect } from "react";
import type { CounterEvent } from "@/lib/metrics/counters";

/**
 * Анонимная отметка «экран открыт» для воронки (docs/metrics.md): +1 к числу за день.
 * Без cookie (credentials: "omit") и без идентификаторов; сбой молча игнорируется.
 */
export function CountVisit({ event }: { event: CounterEvent }) {
  useEffect(() => {
    fetch("/api/metrics/hit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event }),
      credentials: "omit",
      keepalive: true,
    }).catch(() => {});
  }, [event]);
  return null;
}
