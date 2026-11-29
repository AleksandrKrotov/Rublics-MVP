import { Suspense } from "react";
import { CharacterEditor } from "@/components/character/character-editor";
import { defaultLook, parseLook } from "@/content/character";
import { db } from "@/lib/db";
import { requireReadyPlayer } from "@/lib/player";

// «Изменить образ» — тот же редактор, что при создании персонажа, без ника и без монет.
async function LookEditor() {
  const user = await requireReadyPlayer();
  const p = await db.profile.findUniqueOrThrow({ where: { userId: user.id }, select: { baseLook: true } });
  return <CharacterEditor mode="edit" initialLook={parseLook(p.baseLook) ?? defaultLook} />;
}

export default function LookPage() {
  return (
    <div className="-mx-4 -mt-6">
      <Suspense fallback={<div className="h-[300px] animate-pulse bg-muted" />}>
        <LookEditor />
      </Suspense>
    </div>
  );
}
