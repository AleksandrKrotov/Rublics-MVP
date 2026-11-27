import { Suspense } from "react";
import { CatalogList } from "@/components/market/catalog-list";
import { ASSET_CLASSES, type AssetClassId } from "@/components/market/ui";
import { isSectorId } from "@/content/companies/sectors";
import { getAssetClassAccess } from "@/lib/learning/service";
import { getStockList } from "@/lib/market/queries";
import { requireReadyPlayer } from "@/lib/player";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Catalog({ searchParams }: PageProps<"/market/catalog">) {
  const user = await requireReadyPlayer();
  const [items, access, sp] = await Promise.all([getStockList(user.id), getAssetClassAccess(user.id), searchParams]);
  const query = first(sp.q)?.slice(0, 40) ?? "";
  // ?class=stock|bond и ?sector=<id> — переходы с Главной; неизвестные значения игнорируются
  const cls = first(sp.class)?.toUpperCase();
  const initialClass = ASSET_CLASSES.find((c) => c.id === cls)?.id ?? ("STOCK" as AssetClassId);
  const sector = first(sp.sector);
  const fromHome = sp.class !== undefined || sp.sector !== undefined;
  return (
    <CatalogList
      items={items}
      access={access}
      initialQuery={query}
      initialClass={initialClass}
      initialSector={isSectorId(sector) ? sector : null}
      back={fromHome ? "/" : "/market"}
    />
  );
}

/** Каталог инструментов — макет «7.3 · Каталог инструментов». */
export default function CatalogPage(props: PageProps<"/market/catalog">) {
  return (
    <section className="-mt-2 flex flex-col gap-4">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[20px] bg-white" />}>
        <Catalog {...props} />
      </Suspense>
    </section>
  );
}
