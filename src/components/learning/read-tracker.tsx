"use client";

import { useEffect, useRef, useState } from "react";
import { announceAchievements } from "@/lib/achievement-events";

/**
 * «Урок дочитан»: когда низ урока появился на экране — один раз сообщаем серверу.
 * Сервер начисляет XP только один раз (ключ в журнале), повтор безопасен.
 */
export function ReadTracker({ slug, alreadyRead }: { slug: string; alreadyRead: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [xp, setXp] = useState<number | null>(null);
  useEffect(() => {
    if (alreadyRead || !ref.current) return;
    let sent = false;
    const obs = new IntersectionObserver((entries) => {
      if (sent || !entries.some((e) => e.isIntersecting)) return;
      sent = true;
      obs.disconnect();
      fetch(`/api/learning/lessons/${encodeURIComponent(slug)}/read`, { method: "POST" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { xp: number } | null) => {
          announceAchievements();
          if (d && d.xp > 0) setXp(d.xp);
        })
        .catch(() => {});
    });
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, [slug, alreadyRead]);
  return (
    <div ref={ref} aria-live="polite">
      {xp != null && (
        <div className="rounded-2xl bg-violet-soft px-4 py-3 text-center text-[15px] font-semibold text-violet">
          Урок дочитан: +{xp} XP
        </div>
      )}
    </div>
  );
}
