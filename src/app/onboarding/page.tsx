import { Suspense } from "react";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { consentNeeds } from "@/lib/player";
import { requireUser } from "@/lib/session";
import { OnboardingTest } from "./onboarding-test";

async function OnboardingGate() {
  const user = await requireUser();
  const profile = await db.profile.findUniqueOrThrow({
    where: { userId: user.id },
    select: { ageConfirmedAt: true, consentVersion: true, onboardingDoneAt: true },
  });
  if (consentNeeds(profile).any) redirect("/welcome");
  if (profile.onboardingDoneAt) redirect("/");
  return <OnboardingTest />;
}

export default function OnboardingPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-4 pt-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
      <Suspense fallback={<div className="mt-16 h-80 animate-pulse rounded-xl bg-muted" />}>
        <OnboardingGate />
      </Suspense>
    </main>
  );
}
