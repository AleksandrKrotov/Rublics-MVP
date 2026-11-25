import { Suspense } from "react";
import Link from "next/link";
import { IconSearch } from "@/components/icons";
import { SecuritiesList } from "@/components/market/securities-list";
import { roundButton, ScreenHeader } from "@/components/market/ui";
import { getAssetClassAccess } from "@/lib/learning/service";
import { getStockList } from "@/lib/market/queries";
import { requireReadyPlayer } from "@/lib/player";

async function Favorites() {
  const user = await requireReadyPlayer();
  const [items, access] = await Promise.all([getStockList(user.id), getAssetClassAccess(user.id)]);
  return <SecuritiesList items={items} mode="favorites" access={access} />;
}

/** «5 · Избранное». */
export default function FavoritesPage() {
  return (
    <section className="-mt-2 flex flex-col gap-4">
      <ScreenHeader
        back="/market"
        title="Избранное"
        action={
          <Link href="/market/catalog" aria-label="Поиск ценных бумаг" className={roundButton}>
            <IconSearch size={20} />
          </Link>
        }
      />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[20px] bg-white" />}>
        <Favorites />
      </Suspense>
    </section>
  );
}
