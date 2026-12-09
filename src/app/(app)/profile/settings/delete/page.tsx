// Удаление аккаунта (макет «15.2»): подтверждение. После — экран /account-deletion с датой и отменой.
import { profile as cfg } from "@/config/economy";
import { notFound } from "next/navigation";
import { isDemoMode } from "@/lib/demo/guard";
import { requireReadyPlayer } from "@/lib/player";
import { BackHeader } from "../ui";
import { DeleteForm } from "./delete-form";

export default async function DeleteAccountPage() {
  await requireReadyPlayer();
  // Демо-стенд: удаления нет, демо-игрок удаляется сам через сутки
  if (isDemoMode()) notFound();
  return (
    <div className="flex flex-col gap-4">
      <BackHeader title="Удаление аккаунта" href="/profile/settings" />
      <div className="flex flex-col items-center gap-3 rounded-3xl bg-white px-4 pt-5 pb-6 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-[#fce2e1] text-brand">
          <svg viewBox="0 0 24 24" aria-hidden className="ic size-7" width="28" height="28">
            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
          </svg>
        </span>
        <h2 className="text-[22px] font-bold">Удалить аккаунт?</h2>
        <p className="text-[15px] leading-[1.5] text-t2">
          Профиль, портфель, прогресс, достижения, образ и монеты исчезнут. Мы подождём {cfg.accountDeletionGraceDays} дней:
          до этого удаление можно отменить — войди и нажми «Отменить удаление».
        </p>
        <DeleteForm />
      </div>
    </div>
  );
}
