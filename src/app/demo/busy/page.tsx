// Демо-стенд: слишком много новых демо-игроков (лимит demo.* в economy.ts) или сбой при создании.
// Вне демо — 404.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { isDemoMode } from "@/lib/demo/guard";

async function Busy({ searchParams }: { searchParams: Promise<{ retry?: string; error?: string }> }) {
  const { retry, error } = await searchParams;
  if (!isDemoMode()) notFound();
  const minutes = Math.max(1, Math.ceil(Number(retry) / 60) || 1);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-[22px] font-bold">{error ? "Демо сейчас не открылось" : "Слишком много входов в демо"}</h1>
      <p className="text-[15px] leading-[1.5] text-t2">
        {error
          ? "Что-то пошло не так при подготовке демо-игрока. Попробуй ещё раз через минуту."
          : `Из этой сети уже открыли много демо-игроков. Попробуй через ${minutes} мин. — или продолжи в уже открытой вкладке.`}
      </p>
      <a href="/api/demo/start" className="rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-white">
        Попробовать снова
      </a>
    </main>
  );
}

export default function DemoBusyPage(props: { searchParams: Promise<{ retry?: string; error?: string }> }) {
  return (
    <Suspense>
      <Busy {...props} />
    </Suspense>
  );
}
