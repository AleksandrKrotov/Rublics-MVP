// Профиль — «Достижения» (макет «13.1»): N из M, фильтры по редкости, плитки, карточка (макет «13.5»).
// ?a=<code> — сразу открыть карточку (переход с витрины и из тоста).
import { Suspense } from "react";
import { AchievementsBoard } from "@/components/achievements/achievements-board";
import { ProfileHeader, ProfileTabs } from "@/components/profile/profile-header";
import { profile } from "@/config/economy";
import { getAchievements } from "@/lib/achievements/queries";
import { requireReadyPlayer } from "@/lib/player";
import { getProfileHeader } from "@/lib/profile/service";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function AchievementsTab({ searchParams }: PageProps<"/profile/achievements">) {
  const user = await requireReadyPlayer();
  const [header, items, sp] = await Promise.all([getProfileHeader(user.id), getAchievements(user.id), searchParams]);
  return (
    <>
      <ProfileHeader data={header} />
      <ProfileTabs active="achievements" />
      <div className="mt-4">
        <AchievementsBoard items={items} showcaseSlots={profile.showcaseSlots} initialCode={first(sp.a) ?? null} showSummary />
      </div>
    </>
  );
}

export default function ProfileAchievementsPage(props: PageProps<"/profile/achievements">) {
  return (
    <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-3xl bg-white" />}>
      <AchievementsTab {...props} />
    </Suspense>
  );
}
