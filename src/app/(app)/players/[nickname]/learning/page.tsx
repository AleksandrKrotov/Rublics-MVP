// Профиль другого игрока — «Обучение» (макет «14.3»): текущий блок и карта пути — пройденные блоки, шаги и медали.
// Результаты тестов, ошибки и темы для повторения остаются у игрока.
import { IconCheck, IconLock, IconMedal } from "@/components/icons";
import { ProfileHeader, ProfileTabs } from "@/components/profile/profile-header";
import { plural } from "@/lib/format";
import { getPublicLearning } from "@/lib/profile/public";
import { cn } from "@/lib/utils";
import { PlayerUnavailable, PrivacyNote, resolvePlayer } from "../shared";

export default async function PlayerLearningPage({ params }: PageProps<"/players/[nickname]/learning">) {
  const player = await resolvePlayer(params, "/learning");
  if (player.state !== "ok") return <PlayerUnavailable />;
  const data = await getPublicLearning(player.userId, player.demo);
  const { active } = data;

  return (
    <>
      <ProfileHeader data={data.header} publicView />
      <ProfileTabs active="learning" base={player.base} />
      <div className="mt-4 flex flex-col gap-4" data-testid="player-learning">
        {active && (
          <div className="flex flex-col gap-1 rounded-3xl bg-violet py-[18px] pr-4 pl-5 text-white">
            <span className="text-[13px] font-medium opacity-85">{active.done ? "Пройдено всё, что открыто" : "Сейчас на пути"}</span>
            <span className="text-[22px] leading-[1.2] font-bold">
              Блок {active.index + 1}: {active.title}
            </span>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <h2 className="px-1 text-xl font-bold">Карта пути</h2>
          <div className="overflow-hidden rounded-[20px] bg-white" data-testid="profile-path">
            {data.blocks.map((b, i) => {
              const isActive = active != null && i === active.index && !b.done;
              const sub = b.done
                ? "пройден"
                : isActive
                  ? `идёт · ${b.stepsDone} из ${b.stepsTotal} ${plural(b.stepsTotal, ["шага", "шагов", "шагов"])}`
                  : b.unlocked
                    ? `${b.stepsDone} из ${b.stepsTotal} ${plural(b.stepsTotal, ["шага", "шагов", "шагов"])}`
                    : "ещё не открыт";
              return (
                <div key={b.id} className={cn("flex items-center gap-3 px-4 py-3.5", i > 0 && "border-t border-line")}>
                  <span
                    className={cn(
                      "flex size-9 flex-none items-center justify-center rounded-full",
                      b.done ? "bg-[#22c55e] text-ink" : isActive ? "bg-brand text-white" : "bg-hair text-t2",
                    )}
                  >
                    {b.done ? <IconCheck size={20} /> : b.unlocked ? <span className="text-[15px] font-bold">{i + 1}</span> : <IconLock size={18} />}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-xs font-medium text-t2">Блок {i + 1}</span>
                    <span className="text-base font-bold">{b.title}</span>
                    <span className="text-[13px] text-t2">{sub}</span>
                  </div>
                  {b.medal && (
                    <span
                      role="img"
                      aria-label={b.medal === "gold" ? "Золотая медаль" : "Медаль"}
                      className={cn(
                        "flex size-8 flex-none items-center justify-center rounded-full",
                        b.medal === "gold" ? "bg-[#fff1b8] text-[#7a5b00]" : "bg-hair text-[#3d3d3d]",
                      )}
                    >
                      <IconMedal size={16} />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <PrivacyNote>Видны только пройденные блоки и медали. Результаты тестов и ошибки остаются у игрока.</PrivacyNote>
      </div>
    </>
  );
}
