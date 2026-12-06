import { Suspense } from "react";
import { CountVisit } from "@/components/metrics/count-visit";
import { housing, learning, market } from "@/config/economy";
import { formatInt } from "@/lib/format";
import { safeNextPath } from "@/lib/safe-redirect";
import { StartSlides, type SlideNumbers } from "./start-slides";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Числа на слайдах — из economy.ts (стартовый счёт, XP за квест и тест, уровень переезда в «Дом с садом»).
const numbers: SlideNumbers = {
  startCapital: formatInt(market.startCapital),
  questXp: learning.quest.default.completeXp,
  bestXp: learning.quest.rewards["choosing-stocks-quest"]?.completeXp ?? learning.quest.default.completeXp,
  testXp: learning.lessonTest.xpPerCorrect * learning.lessonTest.questions,
  housingLevel: housing.stages[3].minLevel,
};

async function Slides({ searchParams }: Props) {
  const sp = await searchParams;
  const next = safeNextPath(typeof sp.next === "string" ? sp.next : null);
  const loginHref = next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`;
  return <StartSlides numbers={numbers} loginHref={loginHref} />;
}

/** Слайды до входа (макеты «00 · Старт», «00.1», «00.2», «00.3»). Видит только незалогиненный игрок (proxy.ts). */
export default function StartPage(props: Props) {
  return (
    <main className="mx-auto min-h-app max-w-md bg-brand">
      <CountVisit event="start_open" />
      <Suspense fallback={<div className="min-h-app bg-brand" />}>
        <Slides {...props} />
      </Suspense>
    </main>
  );
}
