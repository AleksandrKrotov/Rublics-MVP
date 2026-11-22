"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Star } from "lucide-react";
import { setFavorite } from "@/app/(app)/market/actions";
import { cn } from "@/lib/utils";

export function FavoriteButton({ secid, initial }: { secid: string; initial: boolean }) {
  // Подтверждённое сервером значение + мгновенный отклик до ответа
  const [saved, setSaved] = useState(initial);
  const [favorite, setOptimistic] = useOptimistic(saved);
  const [, startTransition] = useTransition();

  return (
    <button
      type="button"
      aria-pressed={favorite}
      aria-label={favorite ? "Убрать из избранного" : "Добавить в избранное"}
      onClick={() =>
        startTransition(async () => {
          const next = !favorite;
          setOptimistic(next);
          const result = await setFavorite({ secid, favorite: next });
          if (result.ok) setSaved(result.favorite);
        })
      }
      className="flex size-10 items-center justify-center rounded-full outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Star
        className={cn("size-6", favorite ? "fill-amber-400 text-amber-400" : "text-muted-foreground")}
        aria-hidden
      />
    </button>
  );
}
