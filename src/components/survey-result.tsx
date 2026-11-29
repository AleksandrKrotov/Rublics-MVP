import { levelTexts, styleTexts, SURVEY_LEVELS, type SurveyLevel, type SurveyStyle } from "@/content/onboarding-survey";

/** Карточки результата опроса (макеты «0.2»–«0.2.2»): стиль на старте и уровень знаний. */
export function SurveyResultCards({ style, level }: { style: SurveyStyle; level: SurveyLevel }) {
  const s = styleTexts[style];
  const l = levelTexts[level];
  const lvl = SURVEY_LEVELS.indexOf(level);
  const bar = (n: number) => (lvl >= n ? "#522c80" : "#d9d3e3");
  return (
    <>
      <div className="relative flex flex-col gap-2.5 overflow-hidden rounded-[28px] bg-brand px-5 pt-5 pb-[22px] text-white" data-testid="survey-style">
        <svg viewBox="0 0 353 260" className="pointer-events-none absolute -top-[90px] -right-[110px] h-[260px] w-[353px]" aria-hidden>
          <circle cx="200" cy="120" r="70" fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="2" />
          <circle cx="200" cy="120" r="110" fill="none" stroke="#fff" strokeOpacity=".11" strokeWidth="2" />
          <circle cx="200" cy="120" r="150" fill="none" stroke="#fff" strokeOpacity=".07" strokeWidth="2" />
        </svg>
        <div className="relative flex items-center justify-between gap-3">
          <span className="text-sm font-semibold opacity-90">Твой стиль на старте</span>
          <span className="flex size-11 flex-none items-center justify-center rounded-full bg-white text-brand">
            <svg viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-[1.8] [stroke-linecap:round] [stroke-linejoin:round]" aria-hidden>
              <path d={s.icon} />
            </svg>
          </span>
        </div>
        <span className="relative text-[36px] leading-[1.05] font-bold">{s.name}</span>
        <span className="relative text-[15px] leading-normal text-white/95">{s.text}</span>
      </div>

      <div className="flex flex-col gap-2.5 rounded-[28px] bg-white p-5" data-testid="survey-level">
        <span className="text-sm font-semibold text-t2">Твой уровень знаний</span>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[30px] leading-[1.1] font-bold">{l.name}</span>
          <svg viewBox="0 0 36 28" width="36" height="28" role="img" aria-label={`Уровень знаний: ${l.name}`} className="flex-none">
            <rect x="0" y="18" width="8" height="10" rx="2.5" fill={bar(0)} />
            <rect x="14" y="9" width="8" height="19" rx="2.5" fill={bar(1)} />
            <rect x="28" y="0" width="8" height="28" rx="2.5" fill={bar(2)} />
          </svg>
        </div>
        <span className="text-[17px] leading-[1.3] font-semibold">{l.lead}</span>
        <span className="text-[15px] leading-normal text-[#3d3d3d]">{l.text}</span>
      </div>
    </>
  );
}
