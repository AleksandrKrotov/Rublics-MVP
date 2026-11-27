"use client";

import { useState } from "react";
import { roundButton } from "@/components/market/ui";

/** «Поделиться»: системное меню телефона, иначе — копия ссылки. */
export function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Отменили меню или нет доступа к буферу — ничего не делаем
    }
  }
  return (
    <div className="relative">
      <button type="button" aria-label="Поделиться" onClick={() => void share()} className={roundButton}>
        <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-none stroke-current stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round]">
          <path d="M12 15V4M8 8l4-4 4 4M5 12v7h14v-7" />
        </svg>
      </button>
      {copied && (
        <span role="status" className="absolute top-12 right-0 rounded-xl bg-ink px-3 py-2 text-[13px] font-medium whitespace-nowrap text-white">
          Ссылка скопирована
        </span>
      )}
    </div>
  );
}
