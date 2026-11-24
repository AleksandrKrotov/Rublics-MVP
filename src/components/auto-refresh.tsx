"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Перерисовывает серверные данные страницы раз в seconds секунд, пока вкладка видима. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
