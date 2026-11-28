import { Suspense } from "react";
import { db } from "@/lib/db";
import { generateNickname } from "@/lib/nickname/generate";
import { requireReadyPlayer } from "@/lib/player";
import { NicknameForm } from "./nickname-form";

// Экран выбора ника. По сценарию открывается после Миссии №1 (первого урока);
// до этого у игрока временный ник «Игрок_NNNN».
async function NicknameContent() {
  const user = await requireReadyPlayer();
  const profile = await db.profile.findUniqueOrThrow({
    where: { userId: user.id },
    select: { nickname: true, nicknameStatus: true },
  });
  const isFirst = profile.nicknameStatus === "TEMP";

  return (
    <>
      <div className="mb-8 space-y-2">
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          {isFirst ? "Придумай ник" : "Смена ника"}
        </h1>
        <p className="text-muted-foreground">
          Так тебя увидят другие игроки в рейтинге. Не пиши настоящее имя, телефон и ссылки.
        </p>
        {!isFirst && (
          <p className="text-sm text-muted-foreground">Сейчас: {profile.nickname}</p>
        )}
      </div>
      <NicknameForm initialSuggestion={generateNickname()} />
    </>
  );
}

export default function NicknamePage() {
  return (
    <main className="mx-auto flex min-h-app max-w-md flex-col justify-center px-4 py-10">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-muted" />}>
        <NicknameContent />
      </Suspense>
    </main>
  );
}
