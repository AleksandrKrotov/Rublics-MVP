import { Suspense } from "react";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { consentNeeds } from "@/lib/player";
import { requireUser } from "@/lib/session";
import { ConsentForm } from "./consent-form";

async function WelcomeContent() {
  const user = await requireUser();
  const profile = await db.profile.findUniqueOrThrow({
    where: { userId: user.id },
    select: { ageConfirmedAt: true, consentVersion: true, consentAcceptedAt: true },
  });
  const needs = consentNeeds(profile);
  if (!needs.any) redirect("/");

  const isUpdate = Boolean(profile.consentAcceptedAt) && needs.needConsent;

  return (
    <>
      <div className="mb-8 space-y-2">
        <p className="text-sm font-semibold tracking-wide text-primary">Рубликс</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          {isUpdate ? "Мы обновили правила" : "Добро пожаловать!"}
        </h1>
        <p className="text-muted-foreground">
          {isUpdate
            ? "Мы изменили текст согласия на обработку данных. Подтверди, что согласен(на), чтобы продолжить."
            : "Перед стартом пара коротких отметок."}
        </p>
      </div>
      <ConsentForm needAge={needs.needAge} needConsent={needs.needConsent} />
    </>
  );
}

export default function WelcomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-muted" />}>
        <WelcomeContent />
      </Suspense>
    </main>
  );
}
