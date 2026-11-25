import { Suspense } from "react";
import { SecuritiesList } from "@/components/market/securities-list";
import { ScreenHeader } from "@/components/market/ui";
import { getAssetClassAccess } from "@/lib/learning/service";
import { getStockList } from "@/lib/market/queries";
import { requireReadyPlayer } from "@/lib/player";

async function Catalog({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const user = await requireReadyPlayer();
  const [items, access, { q }] = await Promise.all([getStockList(user.id), getAssetClassAccess(user.id), searchParams]);
  const query = (Array.isArray(q) ? q[0] : q)?.slice(0, 40) ?? "";
  return <SecuritiesList items={items} mode="catalog" access={access} initialQuery={query} />;
}

/** Каталог: все доступные бумаги, поиск и классы — в стиле макета «5 · Избранное». */
export default function CatalogPage({ searchParams }: PageProps<"/market/catalog">) {
  return (
    <section className="-mt-2 flex flex-col gap-4">
      <ScreenHeader back="/market" title="Каталог" />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[20px] bg-white" />}>
        <Catalog searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
