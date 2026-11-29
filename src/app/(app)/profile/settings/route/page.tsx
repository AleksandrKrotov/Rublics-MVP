// «Мой маршрут»: результат вступительного опроса (стиль и уровень знаний) и повтор опроса.
// Маршрут видит только сам игрок; на уроки пока не влияет.
import Link from "next/link";
import { SurveyResultCards } from "@/components/survey-result";
import { db } from "@/lib/db";
import { SURVEY_AGAIN_HREF } from "@/lib/onboarding/links";
import { requireReadyPlayer } from "@/lib/player";
import { cn } from "@/lib/utils";
import { BackHeader, btn } from "../ui";

export default async function MyRoutePage() {
  const user = await requireReadyPlayer();
  const p = await db.profile.findUniqueOrThrow({ where: { userId: user.id }, select: { surveyStyle: true, knowledgeLevel: true } });
  const done = Boolean(p.surveyStyle && p.knowledgeLevel);

  return (
    <div className="flex flex-col gap-4">
      <BackHeader title="Мой маршрут" href="/profile/settings" />
      {p.surveyStyle && p.knowledgeLevel ? (
        <SurveyResultCards style={p.surveyStyle} level={p.knowledgeLevel} />
      ) : (
        <div className="flex flex-col gap-2 rounded-3xl bg-white p-5" data-testid="route-empty">
          <span className="text-[20px] font-bold">Опрос ещё не пройден</span>
          <span className="text-[15px] leading-normal text-t2">
            7 коротких вопросов — и узнаешь свой стиль на старте и уровень знаний.
          </span>
        </div>
      )}
      <p className="px-1 text-[13px] leading-[1.4] text-t2">Маршрут видишь только ты.</p>
      <Link href={SURVEY_AGAIN_HREF} className={cn(btn(done ? "w" : "r"))}>
        {done ? "Пройти опрос заново" : "Пройти опрос"}
      </Link>
    </div>
  );
}
