import { Suspense } from "react";
import { IconSearch } from "@/components/icons";
import { getPortfolioView } from "@/lib/market/queries";
import { requireReadyPlayer } from "@/lib/player";
import { PortfolioView } from "./portfolio-view";

async function Portfolio() {
  const user = await requireReadyPlayer();
  const view = await getPortfolioView(user.id);
  if (!view) return <p className="text-t2">Портфель не найден.</p>;
  return <PortfolioView view={view} />;
}

/** «1 · Портфель»: поиск, баланс, быстрые действия, бумаги по классам. */
export default function PortfolioPage() {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="sr-only">Портфель</h1>
      {/* Поиск ведёт в Каталог с запросом */}
      <form action="/market/catalog" role="search">
        <label className="flex h-12 items-center gap-2.5 rounded-2xl bg-white px-4 text-t2">
          <IconSearch size={20} />
          <input
            type="search"
            name="q"
            placeholder="Поиск ценных бумаг"
            aria-label="Поиск ценных бумаг"
            maxLength={40}
            className="min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-none placeholder:text-t2"
          />
        </label>
      </form>
      <Suspense fallback={<div className="h-[22rem] animate-pulse rounded-3xl bg-white" />}>
        <Portfolio />
      </Suspense>
    </section>
  );
}
