// Аккаунт ждёт удаления (макет «15.2», второе состояние): дата и «Отменить удаление».
// Сюда ведёт любой вход, пока удаление не отменено (pendingEntryStep).
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { deletionDueAt } from "@/lib/account/deletion-rules";
import { formatDayMonth } from "@/lib/nickname/rules";
import { requirePlayerAnyState } from "@/lib/player";
import { CancelDeletion } from "./cancel-deletion";

async function DeletionPending() {
  const { profile } = await requirePlayerAnyState();
  if (!profile.deletionRequestedAt) redirect("/");
  const due = deletionDueAt(profile.deletionRequestedAt);
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl bg-white px-4 pt-6 pb-6 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-[#fff1b8] text-[#7a5b00]">
        <svg viewBox="0 0 24 24" aria-hidden className="ic size-7" width="28" height="28">
          <path d="M12 5a8 8 0 100 16 8 8 0 000-16zM12 9v4l3 2M9 2h6" />
        </svg>
      </span>
      <h1 className="text-[22px] font-bold" data-testid="deletion-date">
        Аккаунт будет удалён {formatDayMonth(due)}
      </h1>
      <p className="text-[15px] leading-[1.5] text-t2">
        До этой даты всё можно вернуть: нажми «Отменить удаление». Потом профиль, портфель, прогресс и монеты удалятся навсегда.
      </p>
      <CancelDeletion />
    </div>
  );
}

export default function AccountDeletionPage() {
  return (
    <main className="mx-auto flex min-h-app max-w-md flex-col justify-center bg-page px-4 py-10">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-3xl bg-muted" />}>
        <DeletionPending />
      </Suspense>
    </main>
  );
}
