"use client";

// Квест-история (1.8 «Все покупают»): логика и тексты прототипа методиста перенесены как есть —
// 6 сцен, счёт игрока, «Хладнокровие», итоговый счёт, советы, ловушки и «А если бы…». Данные — quests/<slug>.json.

import { useState } from "react";
import { OptionButton, LETTERS, QuestCover, QuestEnd, QuestReward, finishQuest, type QuestFinish } from "@/components/learning/quest-shared";
import { BottomBar, CloseLink, primaryBtn } from "@/components/learning/ui";
import { learning } from "@/config/economy";
import type { StoryQuest } from "@/lib/learning/content";
import { accountStates, coldCount, scenePrice, storySummary, storyTier, type Account } from "@/lib/learning/quest-story";
import { cn } from "@/lib/utils";

const VC = {
  best: { main: "#22c55e", fg: "#000000", label: "Лучшее решение" },
  ok: { main: "#f5b50b", fg: "#000000", label: "Допустимо" },
  trap: { main: "#e9110b", fg: "#ffffff", label: "Ловушка" },
} as const;
const TIER = { green: { bg: "#22c55e", fg: "#000000" }, violet: { bg: "#ede7f5", fg: "#522c80" }, red: { bg: "#fce2e1", fg: "#e9110b" } };

const fmt = (n: number) => Math.round(Math.abs(n)).toLocaleString("ru-RU");
const sgn = (n: number) => (Math.round(n) > 0 ? "+" : Math.round(n) < 0 ? "−" : "") + fmt(n) + " ₽";
const col = (n: number) => (Math.round(n) > 0 ? "#15803d" : Math.round(n) < 0 ? "#e9110b" : "#6b6b6b");
const sharesWord = (n: number) => {
  const a = n % 10;
  const b = n % 100;
  if (a === 1 && b !== 11) return "акция";
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return "акции";
  return "акций";
};
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function sumLines(s: Account, p: number, company: string) {
  const out = [{ k: company, v: s.sh > 0 ? `${s.sh} ${sharesWord(s.sh)} · ${fmt(s.sh * p)} ₽ (${sgn(s.sh * p - s.cost)})` : "акций нет", red: false }];
  out.push({ k: "Свободно", v: `${fmt(s.cash)} ₽`, red: false });
  if (s.debt > 0) out.push({ k: "Долг брату", v: `${fmt(s.debt)} ₽`, red: true });
  if (s.extra > 0) out.push({ k: "Заплачено Олегу", v: `${fmt(s.extra)} ₽`, red: true });
  return out;
}

function afterLine(s: Account, p: number, names: StoryQuest["names"]) {
  const parts = [s.sh > 0 ? `Теперь в ${names.in} ${s.sh} ${sharesWord(s.sh)} на ${fmt(s.sh * p)} ₽` : `Акций ${names.of} у тебя нет`, `свободно ${fmt(s.cash)} ₽`];
  if (s.debt > 0) parts.push(`долг ${fmt(s.debt)} ₽`);
  return parts.join(" · ");
}

export function StoryQuestRunner({ slug, quest, caption, next }: { slug: string; quest: StoryQuest; caption: string; next: { href: string; title: string } | null }) {
  const n = quest.scenes.length;
  const [step, setStep] = useState(0); // 0 — обложка, 1…n — сцены, n+1 — итоги
  const [picks, setPicks] = useState<number[]>(() => Array(n).fill(-1));
  const [sel, setSel] = useState<number | null>(null);
  const [finish, setFinish] = useState<QuestFinish | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const short = quest.names.short;
  const bestXp = learning.quest.bestXp.story;
  const S = accountStates(quest, picks);
  const cold = coldCount(quest, picks);

  const restart = () => {
    setStep(0);
    setPicks(Array(n).fill(-1));
    setSel(null);
    setFinish(null);
    setError(null);
    window.scrollTo({ top: 0 });
  };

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

  if (step === 0) {
    return (
      <QuestCover
        badge="Квест"
        caption={caption}
        title={quest.title}
        paragraphs={quest.description}
        chips={[`${n} сцен`, `+${learning.quest.completeXp} XP за прохождение`, `+${bestXp} XP за лучшее решение`]}
        note={`${quest.note} XP начисляются только в первый раз.`}
        onStart={() => setStep(1)}
        art={
          <div className="absolute inset-0 flex flex-col justify-center gap-2 px-5" aria-hidden>
            <span className="absolute top-4 right-5 text-[44px] font-black text-white/15">{quest.ticker}</span>
            {quest.coverChat.map((t, k) => (
              <span key={k} className={cn("max-w-[75%] rounded-2xl bg-white/12 px-3 py-1.5 text-[13px]", k % 2 ? "self-end" : "self-start")}>
                {t}
              </span>
            ))}
          </div>
        }
      />
    );
  }

  // ── Сцена ──
  if (step <= n) {
    const i = step - 1;
    const sc = quest.scenes[i];
    const price = scenePrice(quest, step);
    const answered = picks[i] >= 0;
    const o = answered ? sc.options[picks[i]] : null;
    const v = o ? VC[o.verdict] : null;
    const held = answered ? S[step] : S[i];
    const avg = held.sh > 0 ? held.cost / held.sh : 0;
    // Мини-график цены до текущего дня (масштаб прототипа)
    const X = (k: number) => 8 + (345 / n) * k;
    const Y = (p: number) => 62 - (p - 70) * 0.5;
    const pts = quest.prices.slice(0, step + 1).map((p, k) => `${X(k).toFixed(1)},${Y(p).toFixed(1)}`).join(" ");
    let after = o && o.action.t !== "none" ? afterLine(S[step], price, quest.names) : "";
    if (o && after && S[step].noCash && (o.action.t === "all" || o.action.t === "fee")) after = `Свободных денег не осталось, так что купить было нечего. ${after}`;

    const cta = () => {
      if (!answered) {
        if (sel == null) return;
        const np = picks.slice();
        np[i] = sel;
        setPicks(np);
        setSel(null);
        return;
      }
      setStep(step + 1);
      window.scrollTo({ top: 0 });
      if (step === n) void submit(picks);
    };

    return (
      <div className="flex flex-col gap-4">
        <div className="sticky top-0 z-10 -mx-4 -mt-6 flex flex-col gap-3 bg-page px-4 pt-6 pb-2">
          <div className="flex items-center gap-3">
            <CloseLink label="Выйти из квеста" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="text-[13px] font-medium text-t2">
                Сцена {step} из {n}
              </span>
              <div className="flex gap-1" aria-hidden>
                {quest.scenes.map((_, k) => (
                  <i key={k} className={cn("h-1 flex-1 rounded-sm", k < step ? "bg-violet" : "bg-hair")} />
                ))}
              </div>
            </div>
            <span className="flex h-8 items-center gap-1 rounded-2xl bg-white px-3 text-[13px] font-bold" aria-label={`Хладнокровие ${cold} из ${n}`}>
              ❄ {cold}/{n}
            </span>
          </div>
          <div className="flex flex-col gap-1 rounded-3xl bg-white px-4 pt-3 pb-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-[20px] font-bold">{price} ₽</span>
                <span className={cn("rounded-xl px-2 py-0.5 text-[12px] font-bold", sc.up ? "bg-[#dcfce7] text-pos" : "bg-[#fce2e1] text-brand")}>{sc.delta}</span>
              </div>
              <span className="text-[13px] font-bold text-t2">{quest.ticker}</span>
            </div>
            <svg viewBox="0 0 361 70" width="100%" height="70" role="img" aria-label={`График цены акции «${quest.company}» до текущего дня`}>
              {avg > 0 && (
                <>
                  <line x1="0" y1={Y(avg)} x2="361" y2={Y(avg)} stroke="#c9c9c4" strokeDasharray="4 4" />
                  <text x="357" y={Y(avg) - 5} textAnchor="end" fontSize="10" fill="#6b6b6b">
                    твоя средняя цена {Math.round(avg)} ₽
                  </text>
                </>
              )}
              <polyline points={pts} fill="none" stroke="#522c80" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx={X(step)} cy={Y(price)} r="6" fill="#522c80" />
              <circle cx={X(step)} cy={Y(price)} r="2.5" fill="#fff" />
            </svg>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-t2">День {sc.day}</span>
            <span className={cn("rounded-xl px-2 py-0.5 text-[12px] font-bold", sc.advice ? "bg-ink text-white" : "bg-violet-soft text-violet")}>
              {sc.advice ? `Совет: ${sc.advice.who}` : "Твоё решение"}
            </span>
          </div>
          <h2 className="m-0 text-[24px] font-bold">{sc.title}</h2>
        </div>

        <section className="flex flex-col gap-1.5 rounded-3xl bg-white p-4" aria-label="Твой счёт">
          <span className="text-[13px] font-semibold text-t2">{sc.advice ? "Твой счёт · сегодня решаешь не за себя" : "Твой счёт"}</span>
          {sumLines(S[i], price, short).map((l) => (
            <div key={l.k} className="flex justify-between gap-3 text-[14px]">
              <span className="text-t2">{l.k}</span>
              <span className={cn("text-right font-semibold", l.red && "text-brand")}>{l.v}</span>
            </div>
          ))}
        </section>

        <section className="flex flex-col gap-2.5 rounded-3xl bg-ink p-4 text-white" aria-label={sc.source}>
          <span className="text-[12px] font-semibold text-white/60">{sc.source}</span>
          {sc.chat.map(([who, text], k) => (
            <div key={k} className="flex flex-col gap-0.5">
              <span className="text-[12px] font-bold" style={{ color: quest.colors[who] ?? "#b5b5b5" }}>
                {who}
              </span>
              <span className={cn("text-[15px] leading-snug", who === "Ты" && "italic")}>{text}</span>
            </div>
          ))}
        </section>

        <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
          <legend className="mb-1 text-[18px] font-bold">{sc.question}</legend>
          <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Варианты ответа">
            {sc.order.map((orig, pos) => {
              const op = sc.options[orig];
              const chosen = answered && picks[i] === orig;
              return (
                <OptionButton
                  key={orig}
                  letter={LETTERS[pos]}
                  text={op.text}
                  picked={chosen || (!answered && sel === orig)}
                  disabled={answered}
                  dim={answered && !chosen}
                  tone={chosen ? VC[op.verdict] : undefined}
                  onClick={() => !answered && setSel(orig)}
                />
              );
            })}
          </div>
        </fieldset>

        {o && v && (
          <section className="flex flex-col gap-2 rounded-3xl bg-white p-4" role="status">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-xl px-2.5 py-1 text-[13px] font-bold" style={{ background: v.main, color: v.fg }}>
                {o.verdict === "best" ? v.label : `${v.label}: ${o.trap}`}
              </span>
              {o.verdict === "best" && <span className="rounded-xl bg-violet-soft px-2.5 py-1 text-[13px] font-bold text-violet">Хладнокровие +1</span>}
            </div>
            <span className="text-[15px] leading-snug">{o.reaction}</span>
            {after && <span className="text-[13px] font-semibold text-t2">{after}</span>}
            <div className="flex flex-col gap-1 rounded-2xl bg-page p-3">
              <span className="text-[13px] font-bold">Разбор</span>
              <span className="text-[14px] leading-snug">{o.why}</span>
            </div>
          </section>
        )}

        <BottomBar>
          <button type="button" className={primaryBtn} disabled={!answered && sel == null} onClick={cta}>
            {!answered ? "Ответить" : step === n ? "Смотреть итоги" : "Дальше"}
          </button>
        </BottomBar>
      </div>
    );
  }

  // ── Итоги ──
  const sum = storySummary(quest, picks);
  const tier = storyTier(quest, sum.cold);
  const fin = sum.fin;
  const finalLines = [
    { k: short, v: fin.sh > 0 ? `${fin.sh} ${sharesWord(fin.sh)} × ${sum.finalPrice} ₽ = ${fmt(fin.sh * sum.finalPrice)} ₽` : "акций нет" },
    { k: "Свободно", v: `${fmt(fin.cash)} ₽` },
    ...(fin.debt > 0 ? [{ k: "Долг брату", v: `−${fmt(fin.debt)} ₽` }] : []),
    ...(fin.extra > 0 ? [{ k: "Олегу за «VIP»", v: `−${fmt(fin.extra)} ₽` }] : []),
    { k: `Самый страшный день (${quest.scenes[quest.worstScene - 1].day}-й)`, v: sgn(sum.worst) },
  ];
  const advice = quest.scenes.flatMap((sc, i) => (sc.advice && picks[i] >= 0 ? [{ sc, o: sc.options[picks[i]] }] : []));
  const traps = quest.scenes.flatMap((sc, i) => {
    const o = sc.options[picks[i]];
    return o && o.verdict !== "best" ? [{ n: i + 1, name: cap(o.trap), help: sc.help, v: VC[o.verdict] }] : [];
  });
  const X = (k: number) => 8 + (345 / n) * k;
  const Y2 = (p: number) => 100 - (p - 70) * 0.8;

  return (
    <div className="flex flex-col gap-4 pt-2" data-testid="quest-result">
      <section className="flex flex-col gap-2 rounded-3xl p-5" style={{ background: TIER[tier.tone].bg, color: TIER[tier.tone].fg }}>
        <span className="text-[13px] font-semibold opacity-80">Квест пройден · день {quest.finalDay}</span>
        <h1 className="m-0 text-[28px] leading-tight font-bold">{tier.name}</h1>
        <span className="text-[15px] leading-snug">{tier.text}</span>
      </section>

      <section className="flex flex-col gap-2 rounded-3xl bg-ink p-4 text-white">
        <span className="text-[13px] font-semibold text-white/60">Твой счёт на {quest.finalDay}-й день</span>
        <div className="flex items-baseline gap-2">
          <span className="text-[32px] font-bold">{fmt(sum.finalValue)} ₽</span>
          <span className="text-[15px] font-bold" style={{ color: Math.round(sum.delta) >= 0 ? "#9be3b0" : "#ff8a8a" }}>
            {sgn(sum.delta)}
          </span>
        </div>
        {finalLines.map((l) => (
          <div key={l.k} className="flex justify-between gap-3 text-[14px]">
            <span className="text-white/60">{l.k}</span>
            <span className="text-right font-semibold">{l.v}</span>
          </div>
        ))}
      </section>

      {advice.length > 0 && (
        <section className="flex flex-col gap-3 rounded-3xl bg-white p-4">
          <span className="text-[18px] font-bold">Твои советы</span>
          {advice.map(({ sc, o }) => (
            <div key={sc.day} className="flex items-start gap-3">
              <span className="flex size-10 flex-none items-center justify-center rounded-full text-[15px] font-bold" style={{ background: VC[o.verdict].main, color: VC[o.verdict].fg }}>
                {sc.advice!.initial}
              </span>
              <div className="flex flex-col gap-0.5">
                <span className="text-[14px] font-bold">{sc.advice!.who}</span>
                <span className="text-[14px] leading-snug">{o.outcome}</span>
              </div>
            </div>
          ))}
          <div className="rounded-2xl bg-page p-3 text-[14px] leading-snug">{quest.adviceNote}</div>
        </section>
      )}

      <section className="flex flex-col gap-2 rounded-3xl bg-white p-4">
        <div className="flex items-center justify-between">
          <span className="text-[18px] font-bold">Твои {n === 6 ? "шесть" : n} решений</span>
          <span className="text-[13px] font-bold text-violet">
            Хладнокровие {sum.cold}/{n}
          </span>
        </div>
        <svg viewBox="0 0 361 112" width="100%" height="112" role="img" aria-label="Весь график цены с отмеченными решениями">
          <polyline points={quest.prices.map((p, k) => `${X(k).toFixed(1)},${Y2(p).toFixed(1)}`).join(" ")} fill="none" stroke="#522c80" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          {quest.scenes.map((sc, i) => {
            const o = sc.options[picks[i]];
            return <circle key={i} cx={X(i + 1)} cy={Y2(quest.prices[i + 1])} r="7" fill={o ? VC[o.verdict].main : "#c9c9c4"} stroke="#fff" strokeWidth="2" />;
          })}
        </svg>
        <div className="flex flex-wrap gap-3 text-[12px]">
          {(["best", "ok", "trap"] as const).map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <i className="inline-block size-2.5 rounded-full" style={{ background: VC[k].main }} />
              {k === "best" ? "лучшее решение" : k === "ok" ? "допустимо" : "ловушка"}
            </span>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-3xl bg-white p-4">
        <span className="text-[18px] font-bold">Твои ловушки</span>
        {traps.length === 0 && <span className="text-[14px] leading-snug">{quest.noTraps}</span>}
        {traps.map((t) => (
          <div key={t.n} className="flex items-start gap-3">
            <span className="flex size-8 flex-none items-center justify-center rounded-full text-[13px] font-bold" style={{ background: t.v.main, color: t.v.fg }}>
              {t.n}
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="text-[14px] font-bold">{t.name}</span>
              <span className="text-[13px] leading-snug text-t2">Что помогает: {t.help}</span>
            </div>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-2 rounded-3xl bg-white p-4">
        <span className="text-[18px] font-bold">А если бы {short} пошла иначе?</span>
        <span className="text-[13px] leading-snug text-t2">
          Итог в рублях к стартовым {fmt(quest.startCash)} ₽, если бы на {quest.finalDay}-й день акция стоила {quest.whatIf.prices.join(", ").replace(/, (\d+)$/, " или $1")} ₽.
        </span>
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="text-t2">
              <th className="py-1.5 text-left font-medium">
                <span className="sr-only">Кто</span>
              </th>
              {quest.whatIf.prices.map((p) => (
                <th key={p} scope="col" className="py-1.5 text-right font-semibold">
                  {p} ₽{p === sum.finalPrice ? " · так вышло" : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sum.whatIf.map((r) => (
              <tr key={r.name} className={cn("border-t border-line", r.you && "bg-violet-soft")}>
                <th scope="row" className="py-2 pr-2 text-left font-medium">
                  {r.name}
                </th>
                {r.values.map((d, k) => (
                  <td key={k} className="py-2 text-right font-semibold whitespace-nowrap" style={{ color: col(d) }}>
                    {sgn(d)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-col gap-1 rounded-2xl bg-page p-3">
          <span className="text-[13px] font-bold">Честно</span>
          <span className="text-[14px] leading-snug">{quest.whatIf.honest}</span>
        </div>
      </section>

      <section className="flex flex-col gap-2 rounded-3xl bg-white p-4">
        <span className="text-[18px] font-bold">Что взять с собой</span>
        {quest.takeaways.map((t) => (
          <span key={t.title} className="text-[15px] leading-snug">
            <b>{t.title}</b> {t.text}
          </span>
        ))}
      </section>

      {error ? (
        <div className="flex flex-col gap-2 rounded-3xl bg-white p-4" role="alert">
          <span className="text-[14px] text-neg">{error}</span>
          <button type="button" className={primaryBtn} disabled={busy} onClick={() => void submit(picks)}>
            Сохранить результат
          </button>
        </div>
      ) : (
        <QuestReward finish={finish} breakdown={`${learning.quest.completeXp} за прохождение + ${sum.cold * bestXp} за лучшие решения`} />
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
