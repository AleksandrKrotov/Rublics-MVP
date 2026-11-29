"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { undoAccountDeletion } from "@/app/(app)/profile/settings/actions";
import { btn } from "@/app/(app)/profile/settings/ui";
import { authClient } from "@/lib/auth-client";

export function CancelDeletion() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex w-full flex-col gap-3">
      <button type="button" className={btn("k")} disabled={pending} onClick={() => startTransition(() => undoAccountDeletion())}>
        {pending ? "Отменяем…" : "Отменить удаление"}
      </button>
      <button
        type="button"
        className={btn("g")}
        onClick={async () => {
          await authClient.signOut();
          router.replace("/login");
          router.refresh();
        }}
      >
        Выйти
      </button>
    </div>
  );
}
