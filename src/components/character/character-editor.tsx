"use client";

// Редактор персонажа (макет «15.3 · Создание персонажа»): образ → ник → «Привет, ник!» и +монеты.
// Тот же редактор открывает «Изменить образ» в профиле — без шага ника и без монет (mode="edit").
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createCharacter, updateLook } from "@/app/character/actions";
import { CoinIcon } from "@/components/coin-badge";
import { CharacterAvatar } from "@/components/character/avatar";
import { HousingScene } from "@/components/character/housing";
import { lookOption, lookOptions, lookParts, type Look, type LookPart } from "@/content/character";
import { playGesture } from "@/lib/character/motion";
import { profile } from "@/config/economy";
import { formatInt } from "@/lib/format";
import { generateNickname } from "@/lib/nickname/generate";
import { checkChosenNickname } from "@/lib/nickname/rules";
import { cn } from "@/lib/utils";

type Props =
  | { mode: "create"; initialLook: Look; askNickname: boolean; suggestions: string[] }
  | { mode: "edit"; initialLook: Look };

const btn = "flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function CharacterEditor(props: Props) {
  const router = useRouter();
  const [look, setLook] = useState<Look>(props.initialLook);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ nickname: string; coins: number; nextHref: string } | null>(null);
  // Персонаж показывает обновку жестом (только по выбору, без постоянной анимации)
  const art = useRef<HTMLDivElement>(null);
  const pick = (part: LookPart, id: string) => {
    setLook({ ...look, [part]: id });
    playGesture(art.current, part === "hairStyle" || part === "hair" ? "hair" : part === "shoes" || part === "bottom" ? "shuffle" : "pose");
  };
  useEffect(() => {
    if (step === 3) playGesture(art.current, "victory");
  }, [step]);

  // Ник: готовые варианты («Другой вариант») или свой
  const suggestions = props.mode === "create" && props.suggestions.length ? props.suggestions : [generateNickname()];
  const [pool, setPool] = useState(suggestions);
  const [ni, setNi] = useState(0);
  const [own, setOwn] = useState(false);
  const [ownValue, setOwnValue] = useState("");

  const askNickname = props.mode === "create" && props.askNickname;
  const steps = props.mode === "edit" ? 1 : askNickname ? 3 : 2;
  const shownStep = step === 3 && !askNickname ? 2 : step;
  const nick = own ? ownValue.trim() : pool[ni % pool.length];
  const ownCheck = own && ownValue ? checkChosenNickname(ownValue) : null;
  const nickOk = !own || Boolean(ownCheck?.ok);

  const submit = () => {
    setError(null);
    startTransition(async () => {
      if (props.mode === "edit") {
        const res = await updateLook({ look });
        if (!res.ok) return setError(res.error);
        router.push("/profile");
        router.refresh();
        return;
      }
      const res = await createCharacter({ look, nickname: askNickname ? nick : undefined,
        next: new URLSearchParams(window.location.search).get("next") ?? undefined,
      });
      if (!res.ok) return setError(res.error);
      setDone({ nickname: res.nickname, coins: res.coins, nextHref: res.nextHref });
      setStep(3);
    });
  };

  return (
    <div className="flex flex-col">
      <div className="relative h-[300px] overflow-hidden">
        <HousingScene stage={1} />
        {props.mode === "edit" && (
          <Link
            href="/profile"
            aria-label="Назад"
            className="absolute top-3 left-4 flex size-11 items-center justify-center rounded-full bg-white outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <svg viewBox="0 0 24 24" aria-hidden className="ic" width="24" height="24">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </Link>
        )}
        <div ref={art} className="absolute bottom-[30px] left-1/2 -ml-[57px] w-[114px]">
          <CharacterAvatar look={look} emotion={step === 3 ? "happy" : "neutral"} />
        </div>
      </div>

      {steps > 1 && (
        <div className="flex justify-center gap-1.5 pt-3.5" aria-label={`Шаг ${shownStep} из ${steps}`} role="img">
          {Array.from({ length: steps }, (_, i) => (
            <i key={i} className={cn("block h-1.5 w-7 rounded-[3px]", i < shownStep ? "bg-violet" : "bg-[#d4d4cf]")} />
          ))}
        </div>
      )}

      {step === 1 && (
        <div className="flex flex-col gap-[18px] px-4 pt-5 pb-8">
          <div className="flex flex-col gap-1">
            <h1 className="text-[26px] leading-[1.15] font-bold">
              {props.mode === "edit" ? "Изменить образ" : "Собери своего персонажа"}
            </h1>
            <span className="text-[15px] text-t2">
              {props.mode === "edit" ? "Новый образ сразу появится в профиле." : "Его увидят другие игроки. Образ потом можно поменять в профиле."}
            </span>
          </div>
          {lookParts.map(({ part, title, kind }) => (
            <div key={part} className="flex flex-col gap-2" role="radiogroup" aria-label={title}>
              <span className="text-[13px] font-medium text-t2">
                {title}
                {kind === "chip" && <span className="text-ink"> · {lookOption(part, look[part]).label}</span>}
              </span>
              <div className={cn("flex gap-2.5", kind === "chip" && "-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none]")}>
                {lookOptions[part].map((o) => {
                  const on = look[part] === o.id;
                  return kind === "swatch" ? (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={o.label}
                      onClick={() => pick(part, o.id)}
                      className={cn(
                        "flex size-12 flex-none rounded-full border-[3px] bg-white p-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        on ? "border-violet" : "border-transparent",
                      )}
                    >
                      <span className="block size-full rounded-full" style={{ background: o.color }} />
                    </button>
                  ) : (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => pick(part, o.id)}
                      className={cn(
                        "flex h-10 flex-none items-center rounded-[20px] border-2 px-3.5 text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        on ? "border-violet bg-violet-soft text-violet" : "border-transparent bg-white",
                      )}
                    >
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {error && <p role="alert" className="text-sm text-brand">{error}</p>}
          <button
            type="button"
            className={cn(btn, "bg-ink text-white disabled:opacity-60")}
            disabled={pending}
            onClick={() => (props.mode === "edit" || !askNickname ? submit() : setStep(2))}
          >
            {props.mode === "edit" ? (pending ? "Сохраняем…" : "Сохранить образ") : askNickname ? "Дальше" : pending ? "Сохраняем…" : "Готово"}
          </button>
          {props.mode === "edit" && (
            <Link href="/profile" className={cn(btn, "bg-white")}>
              Отмена
            </Link>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-4 px-4 pt-5 pb-8">
          <div className="flex flex-col gap-1">
            <h1 className="text-[26px] leading-[1.15] font-bold">Выбери ник</h1>
            <span className="text-[15px] text-t2">Подбери из предложенных или придумай свой.</span>
          </div>
          {!own ? (
            <div className="flex flex-col gap-3">
              <div className="rounded-[20px] bg-white p-5 text-center text-[28px] font-bold break-all" data-testid="suggested-nickname">
                {nick}
              </div>
              <button
                type="button"
                className={cn(btn, "bg-white")}
                onClick={() => {
                  setError(null);
                  if (ni + 1 >= pool.length) setPool([...pool, generateNickname()]);
                  setNi(ni + 1);
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden className="ic size-[18px]" width="18" height="18">
                  <path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7" />
                </svg>
                Другой вариант
              </button>
              <button type="button" className={cn(btn, "text-violet")} onClick={() => { setOwn(true); setError(null); }}>
                Хочу свой ник
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <label htmlFor="own-nickname" className="px-1 text-[13px] text-t2">
                Твой ник
              </label>
              <div className="flex h-14 items-center rounded-2xl border-[1.5px] border-violet bg-white px-4">
                <input
                  id="own-nickname"
                  type="text"
                  value={ownValue}
                  onChange={(e) => { setOwnValue(e.target.value); setError(null); }}
                  maxLength={profile.nickname.maxLength + 8}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  placeholder="Например, Умный_Енот"
                  aria-describedby="own-nickname-hint"
                  aria-invalid={Boolean(ownCheck && !ownCheck.ok)}
                  className="h-full flex-1 bg-transparent text-[17px] font-semibold outline-none"
                />
              </div>
              <span
                id="own-nickname-hint"
                className={cn("px-1 text-[13px] font-medium", !ownValue ? "text-t2" : ownCheck?.ok ? "text-[#15803d]" : "text-brand")}
              >
                {!ownValue
                  ? `От ${profile.nickname.minLength} до ${profile.nickname.maxLength} символов: буквы, цифры и «_»`
                  : ownCheck?.ok
                    ? "Подходит"
                    : ownCheck?.message}
              </span>
              <button type="button" className={cn(btn, "text-violet")} onClick={() => { setOwn(false); setError(null); }}>
                Подобрать из списка
              </button>
            </div>
          )}
          {error && <p role="alert" className="px-1 text-sm font-medium text-brand">{error}</p>}
          <button
            type="button"
            className={cn(btn, nickOk ? "bg-ink text-white" : "bg-[#d4d4cf] text-t2")}
            disabled={!nickOk || pending}
            onClick={submit}
          >
            {pending ? "Сохраняем…" : "Готово"}
          </button>
          <button type="button" className={btn} onClick={() => setStep(1)}>
            Назад к образу
          </button>
        </div>
      )}

      {step === 3 && done && (
        <div className="flex flex-col items-center gap-4 px-4 pt-5 pb-8 text-center">
          <h1 className="text-[26px] leading-[1.15] font-bold break-all">Привет, {done.nickname}!</h1>
          {done.coins > 0 ? (
            <>
              <span className="text-[15px] leading-[1.45] text-t2">Держи стартовый бонус — монеты пригодятся в гардеробе.</span>
              <div
                className="flex items-center gap-3 rounded-3xl bg-violet-soft px-7 py-4 text-[32px] font-bold text-violet"
                data-testid="character-coins"
                aria-label={`Плюс ${done.coins} монет`}
              >
                <CoinIcon size={44} />+{formatInt(done.coins)}
              </div>
            </>
          ) : (
            <span className="text-[15px] leading-[1.45] text-t2">Персонаж готов.</span>
          )}
          <Link href={done.nextHref} className={cn(btn, "mt-2 bg-ink text-white")}>
            {done.nextHref === "/" ? "На главную" : "Дальше"}
          </Link>
        </div>
      )}
    </div>
  );
}
