"use client";

import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CharacterAvatar } from "@/components/character/avatar";
import { defaultLook, type Look } from "@/content/character";
import { cn } from "@/lib/utils";

export type SlideNumbers = {
  startCapital: string;
  questXp: number;
  bestXp: number;
  testXp: number;
  housingLevel: number;
};

const COIN = "/brand/coin.png";
const shadow = "shadow-[0_14px_32px_rgba(0,0,0,.2)]";

function Coin({ size, className }: { size: number; className: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- локальная картинка, декор
    <img src={COIN} alt="" width={size} height={size} style={{ width: size, height: size }} className={cn("absolute drop-shadow-[0_10px_14px_rgba(0,0,0,.22)]", className)} />
  );
}

function Rings({ cy }: { cy: number }) {
  return (
    <svg viewBox="0 0 393 852" className="pointer-events-none absolute top-0 left-1/2 h-[852px] w-[393px] -translate-x-1/2" aria-hidden>
      {[
        [130, 0.14],
        [200, 0.1],
        [272, 0.07],
        [346, 0.05],
      ].map(([r, o]) => (
        <circle key={r} cx="196" cy={cy} r={r} fill="none" stroke="#fff" strokeOpacity={o} strokeWidth="2" />
      ))}
      <rect x="48" y={cy - 166} width="10" height="10" rx="3" fill="#fff" transform={`rotate(20 53 ${cy - 161})`} />
      <rect x="336" y={cy - 126} width="12" height="12" rx="3" fill="#fff" fillOpacity=".85" transform={`rotate(-15 342 ${cy - 121})`} />
      <rect x="318" y={cy + 64} width="9" height="9" rx="2.5" fill="#522c80" transform={`rotate(30 322 ${cy + 69})`} />
      <rect x="64" y={cy + 94} width="9" height="9" rx="2.5" fill="#522c80" transform={`rotate(-25 68 ${cy + 99})`} />
      <rect x="350" y={cy - 16} width="7" height="7" rx="2" fill="#fff" fillOpacity=".7" transform={`rotate(25 353 ${cy - 11})`} />
    </svg>
  );
}

/** Сцена-коллаж 393×400 по центру слайда (координаты — из макетов). */
function Scene({ top, children }: { top: number; children: ReactNode }) {
  return (
    <div className="relative min-h-[360px] flex-1" aria-hidden>
      <div className="absolute left-1/2 h-[400px] w-[393px] -translate-x-1/2" style={{ top }}>
        {children}
      </div>
    </div>
  );
}

function Pill({ children, className }: { children: ReactNode; className: string }) {
  return <span className={cn("absolute flex items-center rounded-full font-bold shadow-[0_8px_18px_rgba(0,0,0,.2)]", className)}>{children}</span>;
}

function Text({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="relative flex flex-col gap-3 px-6 text-white">
      <h1 className="text-[28px] leading-[1.12] font-bold tracking-[-0.02em]">{title}</h1>
      <p className="text-base leading-[1.45] text-white/90">{children}</p>
    </div>
  );
}

/** 00 · Старт. */
function SlideStart({ n }: { n: SlideNumbers }) {
  return (
    <>
      <Rings cy={400} />
      <Scene top={150}>
        <Coin size={78} className="top-10 left-[158px] -rotate-[8deg]" />
        <Coin size={44} className="top-24 left-11 -rotate-[14deg]" />
        <Coin size={56} className="top-[92px] left-[300px] rotate-[14deg]" />
        <div className="absolute inset-x-0 top-40 flex flex-col items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- локальный логотип */}
          <img src="/brand/wordmark.svg" alt="Рубликс" width={311} height={44} className="block" />
          {/* eslint-disable-next-line @next/next/no-img-element -- локальная надпись */}
          <img src="/brand/tagline.svg" alt="Выбирай опыт с нами" width={309} height={21} className="block" />
        </div>
        <div className={cn("absolute top-[330px] left-[38px] flex w-28 -rotate-6 flex-col gap-1 rounded-[18px] bg-white px-3 py-2.5", shadow)}>
          <span className="text-[11px] font-semibold text-t2">Уровень</span>
          <span className="text-xl leading-none font-bold">1</span>
        </div>
        <div className={cn("absolute top-[314px] left-[243px] rotate-[5deg] rounded-[18px] bg-ink px-3.5 py-2.5 text-[15px] font-bold text-white", shadow)}>
          +{n.questXp} XP
        </div>
      </Scene>
      <h1 className="sr-only">Рубликс — выбирай опыт с нами</h1>
    </>
  );
}

/** 00.1 · Учись интересно. */
function SlideLearn({ n }: { n: SlideNumbers }) {
  return (
    <>
      <Rings cy={266} />
      <Scene top={36}>
        <Coin size={58} className="top-10 left-[264px] rotate-12" />
        <Coin size={46} className="top-[292px] left-[30px] -rotate-[14deg]" />
        <div className={cn("absolute top-[62px] left-10 flex w-64 -rotate-4 flex-col gap-2.5 rounded-3xl bg-white p-4", shadow)}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-t2">Блок 2 · Урок 3</span>
            <span className="flex h-[22px] items-center rounded-[11px] bg-violet-soft px-2 text-[11px] font-bold whitespace-nowrap text-violet">Шаг 3 из 8</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-[3px] bg-hair">
            <div className="h-full w-[38%] bg-violet" />
          </div>
          <span className="mt-0.5 text-[17px] leading-[1.2] font-bold">Что такое акция?</span>
          <div className="flex min-h-11 items-center rounded-[14px] border-2 border-transparent bg-page px-3 text-sm font-medium">Долговая расписка</div>
          <div className="flex min-h-11 items-center gap-2 rounded-[14px] border-2 border-buy bg-white px-3 text-sm font-semibold">
            <span className="flex-1">Часть компании</span>
            <span className="flex size-[22px] flex-none items-center justify-center rounded-full bg-buy">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#000" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </span>
          </div>
        </div>
        <div className="absolute top-[268px] left-[150px] flex w-[206px] rotate-4 flex-col gap-1.5 rounded-[22px] bg-ink p-3 shadow-[0_14px_32px_rgba(0,0,0,.25)]">
          <div className="flex flex-col gap-0.5 rounded-[14px] bg-[#1c1c1c] px-2.5 py-2">
            <span className="text-[11px] font-bold text-[#c9b3e6]">Вера Андреевна</span>
            <span className="text-[13px] leading-[1.35] text-white">Сначала цель, потом сумма. Принято</span>
          </div>
          <span className="flex h-6 items-center self-start rounded-xl bg-buy px-2.5 text-xs font-bold text-ink">Лучшее решение</span>
        </div>
        <Pill className="top-[196px] left-[268px] h-8 rotate-[8deg] bg-violet px-3 text-sm text-white">+{n.bestXp} XP</Pill>
      </Scene>
      <Text title="Учись интересно">
        Наше приложение поможет безопасно освоить навык инвестирования на уроках с игровым форматом и практикой на интересных
        заданиях, приближенных к реальным ситуациям.
      </Text>
    </>
  );
}

const STOCKS = [
  { short: "Хл", name: "Хлебница", price: "50 ₽", change: "+1,2%", bg: "bg-violet", up: true },
  { short: "ЛС", name: "Лайк-Софт", price: "100 ₽", change: "−0,6%", bg: "bg-ink", up: false },
  { short: "МР", name: "Модный Ряд", price: "80 ₽", change: "+0,8%", bg: "bg-brand", up: true },
];

/** 00.2 · Настоящая биржа. */
function SlideMarket({ n }: { n: SlideNumbers }) {
  return (
    <>
      <Rings cy={266} />
      <Scene top={36}>
        <Coin size={54} className="top-[30px] left-[272px] rotate-[14deg]" />
        <div className={cn("absolute top-[50px] left-[46px] flex w-[272px] rotate-3 flex-col gap-1 rounded-3xl bg-white px-4 pt-3.5 pb-1.5", shadow)}>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-t2">Московская биржа</span>
            <span className="flex h-[22px] items-center rounded-[11px] bg-[#dcfce7] px-2 text-[11px] font-bold whitespace-nowrap text-pos">Торги идут</span>
          </div>
          {STOCKS.map((s, i) => (
            <div key={s.short} className={cn("flex min-h-12 items-center gap-2.5", i > 0 && "border-t border-hair")}>
              <span className={cn("flex size-[34px] flex-none items-center justify-center rounded-full text-xs font-bold text-white", s.bg)}>{s.short}</span>
              <span className="flex-1 text-sm font-semibold">{s.name}</span>
              <div className="flex flex-col items-end gap-px">
                <span className="text-sm font-bold">{s.price}</span>
                <span className={cn("text-xs font-bold", s.up ? "text-pos" : "text-brand")}>{s.change}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="absolute top-[304px] left-[30px] flex w-[230px] -rotate-4 flex-col gap-1.5 rounded-[22px] bg-ink px-4 py-3.5 text-white shadow-[0_14px_32px_rgba(0,0,0,.25)]">
          <span className="text-xs font-semibold text-t3">Виртуальный счёт</span>
          <div className="flex items-center gap-2">
            <span className="text-[26px] leading-none font-bold" data-testid="slide-start-capital">{n.startCapital}</span>
            {/* eslint-disable-next-line @next/next/no-img-element -- локальная картинка, декор */}
            <img src={COIN} alt="" width={28} height={28} className="block size-7 flex-none" />
          </div>
          <span className="text-xs text-[#c4c4c4]">рубликов, не настоящих денег</span>
        </div>
        <Pill className="top-[284px] left-[236px] h-[34px] rotate-6 gap-1.5 bg-violet px-3.5 text-[13px] text-white">Без риска</Pill>
      </Scene>
      <Text title="Настоящая биржа">
        В «Рубликс» интегрирована настоящая Московская биржа, но торги проходят на виртуальной валюте. Так можно
        практиковаться, но не нести риск потери денег во время обучения.
      </Text>
    </>
  );
}

const LEADERS: { place: number; name: string; xp: string; look: Look; me?: boolean }[] = [
  { place: 1, name: "Быстрый_Ёж", xp: "2 840", look: { ...defaultLook, skin: "tan", hair: "black", top: "red", hairStyle: "curly", topStyle: "sweatshirt" } },
  { place: 2, name: "Лисий_Хвост", xp: "2 615", look: { ...defaultLook, skin: "light", hair: "red", top: "violet", hairStyle: "tail", face: "soft" } },
  { place: 128, name: "Ты", xp: "340", look: { ...defaultLook, skin: "light", hair: "black", top: "gray" }, me: true },
];

function Avatar({ look, size, ring }: { look: Look; size: number; ring: string }) {
  return (
    <span className={cn("flex flex-none rounded-full p-1", ring)} style={{ width: size, height: size }}>
      <span className="flex flex-1 items-end justify-center overflow-hidden rounded-full bg-violet-soft">
        <CharacterAvatar variant="portrait" look={look} size={size - 8} />
      </span>
    </span>
  );
}

/** 00.3 · Многопользовательский режим. */
function SlideMulti({ n }: { n: SlideNumbers }) {
  return (
    <>
      <Rings cy={266} />
      <Scene top={36}>
        <Coin size={50} className="top-5 left-[280px] rotate-12" />
        <div className={cn("absolute top-10 left-[38px] flex w-[276px] -rotate-3 flex-col gap-1 rounded-3xl bg-white px-3 pt-3.5 pb-2.5", shadow)}>
          <div className="flex items-center justify-between px-1.5 pb-1.5">
            <span className="text-[15px] font-bold">Рейтинг недели</span>
            <span className="flex h-[22px] items-center rounded-[11px] bg-violet-soft px-2 text-[11px] font-bold text-violet">XP</span>
          </div>
          {LEADERS.map((p) => (
            <div key={p.place} className={cn("flex min-h-[46px] items-center gap-2 rounded-[14px] px-1.5", p.me && "bg-[#fce2e1]")}>
              <span className={cn("w-[18px] text-center text-sm font-bold", p.me ? "text-brand" : "text-t2")}>{p.place}</span>
              <Avatar look={p.look} size={34} ring="bg-violet" />
              <span className="flex-1 text-sm font-semibold whitespace-nowrap">{p.name}</span>
              <span className="text-[13px] font-bold whitespace-nowrap">{p.xp}</span>
            </div>
          ))}
        </div>
        <div className="absolute top-[244px] left-[176px] flex w-[170px] rotate-[5deg] items-center gap-2.5 rounded-[22px] bg-white p-3 shadow-[0_14px_32px_rgba(0,0,0,.22)]">
          <Avatar look={LEADERS[2].look} size={46} ring="bg-brand" />
          <div className="flex flex-col gap-[3px]">
            <span className="text-[13px] leading-[1.1] font-bold">Новое жильё</span>
            <span className="flex h-[22px] items-center rounded-[11px] bg-violet-soft px-2 text-[11px] font-bold whitespace-nowrap text-violet">
              Уровень {n.housingLevel}
            </span>
          </div>
        </div>
        <Pill className="top-[278px] left-11 h-8 -rotate-[7deg] bg-violet px-3 text-sm text-white">+{n.testXp} XP</Pill>
      </Scene>
      <Text title="Многопользовательский режим">
        Проходи по образовательному пути и получай за это XP. Больше правильных ответов — выше позиция в рейтинге. А ещё можно
        кастомизировать персонажа и переезжать в новое жильё!
      </Text>
    </>
  );
}

const noop = () => () => {};

const SLIDES = [SlideStart, SlideLearn, SlideMarket, SlideMulti];

/** Слайды до входа (макеты «00»–«00.3»): «Начать»/«Продолжить» или свайп; после последнего — вход по почте. */
export function StartSlides({ numbers, loginHref }: { numbers: SlideNumbers; loginHref: string }) {
  const router = useRouter();
  const scroller = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  // Кнопки работают после гидратации — признак для сценарных тестов
  const ready = useSyncExternalStore(noop, () => true, () => false);
  // Слайд, к которому едем по кнопке: промежуточные позиции плавной прокрутки не меняют текущий
  const target = useRef<number | null>(null);

  const go = (i: number) => {
    const el = scroller.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.current = i;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
    setIdx(i);
  };

  // Свайп: текущий слайд меняется, когда лента встала на слайд
  const onScroll = (el: HTMLDivElement) => {
    const w = Math.max(1, el.clientWidth);
    const i = Math.round(el.scrollLeft / w);
    if (Math.abs(el.scrollLeft - i * w) > 2) return;
    if (target.current != null && target.current !== i) return;
    target.current = null;
    setIdx(i);
  };

  const onNext = () => (idx < SLIDES.length - 1 ? go(idx + 1) : router.push(loginHref));

  return (
    <div
      className="relative flex min-h-app flex-col overflow-hidden bg-brand"
      data-testid="start-slides"
      data-slide={idx}
      data-ready={ready || undefined}
    >
      <div
        ref={scroller}
        onScroll={(e) => onScroll(e.currentTarget)}
        className="flex flex-1 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {SLIDES.map((Slide, i) => (
          <section
            key={i}
            aria-roledescription="слайд"
            aria-label={`Экран ${i + 1} из ${SLIDES.length}`}
            aria-hidden={i !== idx}
            inert={i !== idx}
            className="relative flex w-full flex-none snap-start flex-col overflow-hidden"
          >
            <Slide n={numbers} />
          </section>
        ))}
      </div>

      <div className="relative mt-6 flex flex-col gap-3 px-4 pb-[calc(env(safe-area-inset-bottom)+2rem)]">
        <button type="button" onClick={onNext} className="flex h-[58px] items-center justify-center rounded-[20px] bg-white text-[17px] font-bold text-brand">
          {idx === 0 ? "Начать" : "Продолжить"}
        </button>
        {idx === 0 ? (
          <span className="block h-[35px] px-2 text-center text-xs leading-[1.45] text-white/80">Сервис для подростков от 14 лет</span>
        ) : (
          <div className="flex h-[35px] items-center justify-center gap-2" role="img" aria-label={`Экран ${idx} из ${SLIDES.length - 1}`}>
            {SLIDES.slice(1).map((_, k) => (
              <button
                key={k}
                type="button"
                tabIndex={-1}
                aria-hidden
                onClick={() => go(k + 1)}
                className={cn("block h-2 rounded bg-white transition-[width]", k + 1 === idx ? "w-6" : "w-2 opacity-40")}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
