import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireConsentedPlayer } from "@/lib/player";
import { safeNextPath, stepWithNext } from "@/lib/safe-redirect";
import { SurveyForm } from "./survey-form";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

// Вступительный опрос (макет «0.1») — шаг входа после /welcome, до создания персонажа.
// Шаг уже закрыт (пройден или пропущен) — опрос открывается только повтором из «Мой маршрут» (?again=1).
async function SurveyGate({ searchParams }: Props) {
  const [{ profile }, sp] = await Promise.all([requireConsentedPlayer(), searchParams]);
  const again = one(sp.again) === "1";
  const next = one(sp.next);
  if (profile.onboardingDoneAt && !again) {
    redirect(profile.baseLook ? safeNextPath(next) : stepWithNext("/character", next));
  }
  return <SurveyForm again={again} next={next} />;
}

export default function SurveyPage(props: Props) {
  return (
    <main className="mx-auto min-h-app max-w-md bg-page">
      <Suspense fallback={<div className="h-[600px] animate-pulse bg-muted" />}>
        <SurveyGate {...props} />
      </Suspense>
    </main>
  );
}
