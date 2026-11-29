// Профиль — «Гардероб» (макет «13.4»): копилка-цель, образ по слотам, интерьер, магазин и инвентарь.
// Покупка — лист «13.6», не хватает монет — «13.7», предмет не поместился в новое жильё — состояние из «16».
import { Suspense } from "react";
import { ProfileHeader, ProfileTabs } from "@/components/profile/profile-header";
import { WardrobeBoard } from "@/components/wardrobe/wardrobe-board";
import { db } from "@/lib/db";
import { requireReadyPlayer } from "@/lib/player";
import { getProfileHeader } from "@/lib/profile/service";
import { getWardrobeState } from "@/lib/wardrobe/service";

async function Wardrobe() {
  const user = await requireReadyPlayer();
  const [header, state] = await Promise.all([getProfileHeader(user.id), getWardrobeState(db, user.id)]);
  return (
    <>
      <ProfileHeader data={header} />
      <ProfileTabs active="wardrobe" />
      <WardrobeBoard
        look={header.look}
        coins={state.coins}
        stage={state.housing.stage}
        goal={state.goal}
        displaced={state.housing.displaced}
        owned={state.owned.map((o) => ({
          itemCode: o.itemCode,
          equipped: o.equipped,
          refundableUntil: o.refundableUntil?.toISOString() ?? null,
          pricePaid: o.pricePaid,
        }))}
      />
    </>
  );
}

export default function WardrobePage() {
  return (
    <Suspense fallback={<div className="-mx-4 -mt-6 h-[300px] animate-pulse bg-muted" />}>
      <Wardrobe />
    </Suspense>
  );
}
