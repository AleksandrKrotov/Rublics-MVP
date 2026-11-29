"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { deleteAccount } from "../actions";
import { btn } from "../ui";

export function DeleteForm() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex w-full flex-col gap-3">
      {error && <p role="alert" className="text-sm text-brand">{error}</p>}
      <button
        type="button"
        className={btn("r")}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await deleteAccount({ confirm: true });
            if (res && !res.ok) setError(res.error);
          })
        }
      >
        {pending ? "Удаляем…" : "Удалить аккаунт"}
      </button>
      <Link href="/profile/settings" className={btn("g")}>
        Оставить
      </Link>
    </div>
  );
}
