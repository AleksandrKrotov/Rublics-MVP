import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireReadyPlayer } from "@/lib/player";
import { SignOutButton } from "./sign-out-button";

async function ProfileSummary() {
  const user = await requireReadyPlayer();
  const data = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { publicId: true, profile: { select: { nickname: true } } },
  });

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border p-4">
        <p className="text-lg font-semibold">{data.profile?.nickname}</p>
        <p className="text-sm text-muted-foreground">ID игрока: {data.publicId}</p>
      </div>
      <SignOutButton />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <section className="space-y-6">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Профиль</h1>
      <Suspense fallback={<div className="h-24 animate-pulse rounded-xl bg-muted" />}>
        <ProfileSummary />
      </Suspense>
    </section>
  );
}
