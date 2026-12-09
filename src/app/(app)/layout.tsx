import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AchievementToast } from "@/components/achievements/achievement-toast";
import { BottomNav } from "@/components/bottom-nav";
import { CompanionHost } from "@/components/character/companion";
import { DemoBanner } from "@/components/demo/demo-banner";
import { SplashScreen } from "@/components/splash/splash-screen";
import { OfflineBanner } from "@/components/offline";
import { HousingMoveDialog } from "@/components/wardrobe/housing-move";
import { isDemoMode } from "@/lib/demo/guard";
import { pendingEntryStep } from "@/lib/player";
import { requireUser } from "@/lib/session";

// Вход в разделы извне намеренно ждёт проверку игрока (и может перенаправить),
// поэтому мгновенная навигация в этот layout не ожидается. Между вкладками layout не перерисовывается.
export const instant = false;

/**
 * Проверка игрока при запуске: нет входа → /login, нет согласия → /welcome,
 * опрос /survey, персонаж /character, иначе — разделы с навигацией.
 * Пока проверка идёт, показывается экран загрузки (fallback Suspense).
 * Layout не перерисовывается при переходах по вкладкам, поэтому заставка — только при запуске.
 */
async function PlayerGate({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const step = await pendingEntryStep(user.id);
  if (step) redirect(step);

  return (
    <>
      {isDemoMode() && <DemoBanner />}
      <main className="mx-auto min-h-app max-w-md px-4 pt-6 pb-[calc(76px+env(safe-area-inset-bottom)+24px)]">
        {children}
      </main>
      <OfflineBanner />
      <BottomNav hideSoon={isDemoMode()} />
      <AchievementToast />
      <HousingMoveDialog />
      <CompanionHost />
    </>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<SplashScreen />}>
      <PlayerGate>{children}</PlayerGate>
    </Suspense>
  );
}
