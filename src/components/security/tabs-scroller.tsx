"use client";

import { useEffect, useRef } from "react";

/** Прокручивает ленту вкладок так, чтобы активная была видна (на узком экране «События» за краем). */
export function TabsScroller({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const overflow = active.offsetLeft + active.offsetWidth - (nav.scrollLeft + nav.clientWidth);
    if (overflow > 0) nav.scrollLeft += overflow + 16;
  }, []);
  return (
    <nav ref={ref} aria-label="Разделы бумаги" className={className}>
      {children}
    </nav>
  );
}
