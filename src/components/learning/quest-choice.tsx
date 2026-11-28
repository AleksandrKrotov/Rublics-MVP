"use client";

// «Квест с выбором» (1.3 «Первые 10 000»): обложка → раунды (кейс и 4 варианта) → итог: значок по числу лучших
// вариантов, «Перемотка во времени», разбор раундов, «Что делать в следующий раз», награда, мост к следующему шагу.
// Движок общий: новые квесты такого типа добавляются файлом quests/<slug>.json (type: "choice").

import { useState } from "react";
import { OptionButton, LETTERS, QuestCover, QuestEnd, QuestReward, finishQuest, type QuestFinish } from "@/components/learning/quest-shared";
import { BottomBar, CloseLink, Segments, primaryBtn } from "@/components/learning/ui";
import { formatInt } from "@/lib/format";
import type { ChoiceQuest } from "@/lib/learning/content";
import { questReward } from "@/lib/learning/scoring";
import { cn } from "@/lib/utils";
import { scrollAppToTop } from "@/lib/scroll-top";

const MEDAL = { gold: { bg: "#f5b50b", label: "Золотой значок" }, silver: { bg: "#c9c9c4", label: "Серебряный значок" }, bronze: { bg: "#c0814a", label: "Бронзовый значок" } };

function Rewind({ r }: { r: NonNullable<ChoiceQuest["rewind"]> }) {
  const max = Math.max(...r.rows.flatMap((x) => x.values));
  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-white p-4" aria-label="Перемотка во времени">
      <span className="text-[13px] font-bold text-brand">Перемотка во времени</span>
      <span className="text-[18px] leading-tight font-bold">{r.title}</span>
      <span className="text-[14px] leading-snug text-t2">{r.text}</span>
      <div className="flex flex-col gap-3" role="table" aria-label={r.title}>
        {r.rows.map((row) => (
          <div key={row.label} className="flex flex-col gap-1.5" role="row">
            <span className="text-[13px] font-semibold" role="rowheader">
              {row.label}
            </span>
            {row.values.map((v, k) => (
              <div key={k} className="flex items-center gap-2" role="cell">
                <div className="h-3 rounded-md" style={{ width: `${(v / max) * 70}%`, background: k === 0 ? "#c9c9c4" : "#e9110b" }} />
                <span className="text-[13px] whitespace-nowrap">
                  {k > 0 || row.values[0] !== row.values[1] ? "≈" : ""}
                  {formatInt(v)} ₽
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 text-[12px]">
        {r.columns.map((c, k) => (
          <span key={c} className="flex items-center gap-1.5">
            <i className="inline-block size-2.5 rounded-full" style={{ background: k === 0 ? "#c9c9c4" : "#e9110b" }} />
            {c}
          </span>
        ))}
      </div>
      <span className="text-[12px] leading-snug text-t2">{r.caption}</span>
      <span className="text-[15px] leading-snug font-semibold">{r.takeaway}</span>
    </section>
  );
}

export function ChoiceQuestRunner({ slug, quest, caption, next }: { slug: string; quest: ChoiceQuest; caption: string; next: { href: string; title: string } | null }) {
  const [step, setStep] = useState(0); // 0 — обложка, 1…n — раунды, n+1 — итог
  const [picks, setPicks] = useState<number[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [finish, setFinish] = useState<QuestFinish | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = quest.rounds.length;
  const { completeXp, bestXp } = questReward(slug);

  const restart = () => {
    setStep(0);
    setPicks([]);
    setSel(null);
    setFinish(null);
    setError(null);
    scrollAppToTop();
  };

  if (step === 0) {
    return (
      <QuestCover
        badge={quest.badge}
        caption={caption}
        title={quest.title}
        paragraphs={[quest.description]}
        chips={[`+${completeXp} XP за прохождение`, `+${bestXp} XP за каждый лучший вариант`]}
        note="XP начисляются только в первый раз."
        onStart={() => setStep(1)}
      />
    );
  }

  const submit = async (all: number[]) => {
    setBusy(true);
    setError(null);
    try {
      setFinish(await finishQuest(slug, all));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (step <= n) {
    const r = quest.rounds[step - 1];
    const answer = () => {
      if (sel == null) return;
      const all = [...picks, sel];
      setPicks(all);
      setSel(null);
      setStep(step + 1);
      scrollAppToTop();
      if (all.length === n) void submit(all);
    };
    return (
      <div className="flex flex-col gap-4">
        <div className="-mt-2 flex items-center gap-3">
          <CloseLink label="Выйти из квеста" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="truncate text-[13px] font-medium text-t2">
              {quest.badge} · Раунд {step} из {n}
            </span>
            <Segments total={n} done={step - 1} current />
          </div>
        </div>
        <section className="flex flex-col gap-2.5 rounded-3xl bg-brand px-4 pt-4 pb-5 text-white">
          <span className="self-start rounded-[14px] bg-white/20 px-3 py-1 text-[13px] font-bold">{r.label}</span>
          <h1 className="m-0 text-[24px] leading-tight font-bold">{r.title}</h1>
          <p className="m-0 text-[16px] leading-[1.5]">{r.text}</p>
        </section>
        <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
          <legend className="mb-1 text-[20px] font-bold">{r.question}</legend>
          <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Варианты ответа">
            {r.options.map((o, k) => (
              <OptionButton key={k} letter={LETTERS[k]} text={o.text} picked={sel === k} onClick={() => setSel(k)} />
            ))}
          </div>
        </fieldset>
        <span className="text-[13px] text-t2">Разбор всех раундов — на экране итогов.</span>
        <BottomBar>
          <button type="button" className={primaryBtn} disabled={sel == null} onClick={answer}>
            {step === n ? "Смотреть итоги" : "Ответить"}
          </button>
        </BottomBar>
      </div>
    );
  }

  // ── Итог ──
  const best = picks.filter((p, i) => quest.rounds[i].options[p]?.best).length;
  const res = quest.results.find((x) => best >= x.min) ?? quest.results.at(-1)!;
  return (
    <div className="flex flex-col gap-4 pt-4" data-testid="quest-result">
      <div className="flex flex-col items-center gap-2.5 text-center">
        <span className="flex size-[88px] items-center justify-center rounded-full text-[28px] font-bold text-ink" style={{ background: MEDAL[res.medal].bg }} role="img" aria-label={MEDAL[res.medal].label}>
          {best}/{n}
        </span>
        <span className="text-[13px] font-medium text-t2">Квест пройден · лучших вариантов {best} из {n}</span>
        <h1 className="m-0 text-[28px] leading-tight font-bold">{res.title}</h1>
        <span className="text-[16px] leading-[1.4] text-t2">{res.text}</span>
      </div>

      {quest.rewind && <Rewind r={quest.rewind} />}

      <section className="flex flex-col gap-3 rounded-3xl bg-white p-4" aria-label="Разбор раундов">
        <span className="text-[18px] font-bold">Разбор раундов</span>
        {quest.rounds.map((r, i) => {
          const mine = r.options[picks[i]];
          const bestOpt = r.options.find((o) => o.best)!;
          return (
            <div key={i} className={cn("flex flex-col gap-2 pt-3", i > 0 && "border-t border-line")}>
              <span className="text-[15px] font-bold">
                Раунд {i + 1}. {r.title}
              </span>
              <div className={cn("flex flex-col gap-1 rounded-2xl p-3", mine.best ? "bg-[#dcfce7]" : "bg-[#fce2e1]")}>
                <span className={cn("text-[13px] font-bold", mine.best ? "text-pos" : "text-brand")}>Твой выбор · {mine.grade}</span>
                <span className="text-[14px] font-semibold">{mine.text}</span>
                <span className="text-[14px] leading-snug">{mine.why}</span>
              </div>
              {!mine.best && (
                <div className="flex flex-col gap-1 rounded-2xl bg-page p-3">
                  <span className="text-[13px] font-bold text-pos">{bestOpt.grade}</span>
                  <span className="text-[14px] font-semibold">{bestOpt.text}</span>
                  <span className="text-[14px] leading-snug">{bestOpt.why}</span>
                </div>
              )}
              <details className="text-[14px]">
                <summary className="cursor-pointer font-semibold text-t2">Остальные варианты</summary>
                <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
                  {r.options
                    .filter((o) => o !== mine && o !== bestOpt)
                    .map((o) => (
                      <li key={o.text}>
                        <b>{o.grade}.</b> {o.text} — {o.why}
                      </li>
                    ))}
                </ul>
              </details>
              <span className="text-[14px] leading-snug">{r.summary}</span>
            </div>
          );
        })}
      </section>

      {quest.nextTime && (
        <section className="flex flex-col gap-2 rounded-3xl bg-white p-4">
          <span className="text-[13px] font-bold text-brand">Что делать в следующий раз</span>
          <span className="text-[16px] font-bold">{quest.nextTime.title}</span>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[15px]">
            {quest.nextTime.items.map((it) => (
              <li key={it}>{it}</li>
            ))}
          </ul>
          <span className="text-[14px] leading-snug text-t2">{quest.nextTime.text}</span>
        </section>
      )}

      {error ? (
        <div className="flex flex-col gap-2 rounded-3xl bg-white p-4" role="alert">
          <span className="text-[14px] text-neg">{error}</span>
          <button type="button" className={primaryBtn} disabled={busy} onClick={() => void submit(picks)}>
            Сохранить результат
          </button>
        </div>
      ) : (
        <QuestReward finish={finish} breakdown={`${completeXp} за прохождение + ${best * bestXp} за лучшие варианты`} />
      )}

      {quest.bridge && (
        <section className="flex flex-col gap-1.5 rounded-3xl bg-white p-4">
          <span className="text-[13px] font-semibold text-t2">Дальше{next ? ` · ${next.title}` : ""}</span>
          <span className="text-[15px] leading-snug">{quest.bridge}</span>
        </section>
      )}
      <QuestEnd next={next} onRestart={restart} />
    </div>
  );
}
