import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireConsentedPlayer } from "@/lib/player";
import { OnboardingTest } from "./onboarding-test";

async function OnboardingGate() {
  const { profile } = await requireConsentedPlayer();
  if (profile.onboardingDoneAt) redirect("/");
  return <OnboardingTest />;
}

export default function OnboardingPage() {
  return (
    <main className="mx-auto flex min-h-app max-w-md flex-col px-4 pt-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
      <Suspense fallback={<div className="mt-16 h-80 animate-pulse rounded-xl bg-muted" />}>
        <OnboardingGate />
      </Suspense>
    </main>
  );
}
