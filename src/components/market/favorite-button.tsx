"use client";

import { useOptimistic, useState, useTransition } from "react";
import { setFavorite } from "@/app/(app)/market/actions";
import { IconStar } from "@/components/icons";
import { roundButton } from "@/components/market/ui";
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
      className={cn(roundButton, favorite ? "text-brand" : "text-ink")}
    >
      <IconStar filled={favorite} />
    </button>
  );
}
