import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { SurveyResultCards } from "@/components/survey-result";
import { db } from "@/lib/db";
import { MY_ROUTE_HREF } from "@/lib/onboarding/links";
import { requireConsentedPlayer } from "@/lib/player";
import { safeNextPath, stepWithNext } from "@/lib/safe-redirect";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

// Результат опроса (макеты «0.2»–«0.2.2»). «Начать» — дальше по шагам входа (персонаж) или на Главную;
// после повтора из «Мой маршрут» — обратно туда.
async function ResultGate({ searchParams }: Props) {
  const [{ user, profile }, sp] = await Promise.all([requireConsentedPlayer(), searchParams]);
  const again = one(sp.again) === "1";
  const next = one(sp.next);
  const nextHref = again ? MY_ROUTE_HREF : profile.baseLook ? safeNextPath(next) : stepWithNext("/character", next);

  const p = await db.profile.findUniqueOrThrow({ where: { userId: user.id }, select: { surveyStyle: true, knowledgeLevel: true } });
  // Результата нет (опрос пропущен) — смотреть нечего
  if (!p.surveyStyle || !p.knowledgeLevel) redirect(profile.onboardingDoneAt ? nextHref : "/survey");

  return (
    <div className="flex min-h-app flex-col bg-page">
      <div className="flex flex-1 flex-col gap-4 px-4 pt-7 pb-5">
        <h1 className="mx-1 text-[30px] leading-[1.1] font-bold tracking-[-0.02em]">Твой результат</h1>
        <SurveyResultCards style={p.surveyStyle} level={p.knowledgeLevel} />
      </div>
      <div className="sticky bottom-0 flex-none border-t border-hair bg-white px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1.75rem)]">
        <Link href={nextHref} className="flex h-14 w-full items-center justify-center rounded-[18px] bg-brand text-base font-bold text-white">
          {again ? "Готово" : "Начать"}
        </Link>
      </div>
    </div>
  );
}

export default function SurveyResultPage(props: Props) {
  return (
    <main className="mx-auto min-h-app max-w-md bg-page">
      <Suspense fallback={<div className="h-[600px] animate-pulse bg-muted" />}>
        <ResultGate {...props} />
      </Suspense>
    </main>
  );
}
