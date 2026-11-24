import { Suspense } from "react";
import { loadSecurity } from "@/components/security/load";
import { SecurityShell } from "@/components/security/shell";

async function News({ params }: { params: Promise<{ secid: string }> }) {
  const data = await loadSecurity(params);
  return (
    <SecurityShell data={data} tab="news">
      <div className="flex flex-col gap-1.5 rounded-[20px] bg-white px-4 py-8 text-center">
        <span className="text-[17px] font-bold">Новостей пока нет</span>
        <span className="text-sm text-t2">Скоро здесь появятся главные новости компании простыми словами</span>
      </div>
    </SecurityShell>
  );
}

/** Вкладка «Новости» — пока заглушка. */
export default function NewsPage({ params }: PageProps<"/market/[secid]/news">) {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded-[20px] bg-white" />}>
      <News params={params} />
    </Suspense>
  );
}
