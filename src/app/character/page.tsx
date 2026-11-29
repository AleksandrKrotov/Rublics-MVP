import { Suspense } from "react";
import { redirect } from "next/navigation";
import { CharacterEditor } from "@/components/character/character-editor";
import { defaultLook } from "@/content/character";
import { db } from "@/lib/db";
import { suggestNicknames } from "@/lib/nickname/service";
import { requireConsentedPlayer } from "@/lib/player";

// Создание персонажа (макет «15.3») — шаг входа после вступительного опроса (/survey), последний перед Главной.
// Уже создан — дальше по шагам входа (приложение само перенаправит).
async function CharacterGate() {
  const { user, profile } = await requireConsentedPlayer();
  if (profile.baseLook) redirect("/");
  if (!profile.onboardingDoneAt) redirect("/survey");
  const { nicknameStatus } = await db.profile.findUniqueOrThrow({ where: { userId: user.id }, select: { nicknameStatus: true } });
  const askNickname = nicknameStatus === "TEMP";
  const suggestions = askNickname ? await suggestNicknames(db) : [];
  return <CharacterEditor mode="create" initialLook={defaultLook} askNickname={askNickname} suggestions={suggestions} />;
}

export default function CharacterPage() {
  return (
    <main className="mx-auto min-h-app max-w-md bg-page">
      <Suspense fallback={<div className="h-[300px] animate-pulse bg-muted" />}>
        <CharacterGate />
      </Suspense>
    </main>
  );
}
