import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OPTION_LETTERS, findLetterRefs, optionOrder, relabelExplanation } from "@/lib/learning/option-letters";

type Q = { id: string; options: string[]; correct: number; explanation?: string };
const ROOT = path.join(process.cwd(), "src/content/learning");
const files = ["tests", "exams"].flatMap((d) =>
  fs.readdirSync(path.join(ROOT, d)).map((f) => ({ name: `${d}/${f}`, data: JSON.parse(fs.readFileSync(path.join(ROOT, d, f), "utf8")) })),
);
const questions = files.flatMap((f) => (f.data.questions as Q[]).map((q) => ({ file: f.name, ...q })));

describe("порядок вариантов в попытке", () => {
  it("перестановка, одна и та же для одного ключа, разная для разных", () => {
    const a = optionOrder("att1:q1", 4);
    expect([...a].sort()).toEqual([0, 1, 2, 3]);
    expect(optionOrder("att1:q1", 4)).toEqual(a);
    const seen = new Set(Array.from({ length: 200 }, (_, i) => optionOrder(`att${i}:q1`, 4).join("")));
    expect(seen.size).toBeGreaterThan(15); // из 24 возможных
  });
});

describe("буквы в разборе", () => {
  it("подставляет букву, под которой вариант показан", () => {
    const text = "Вариант В — это все проценты. Вариант Б перепутал пункты (4). Варианты А и Б выдуманы, поэтому Г неверно. Сложить (В) нельзя.";
    // показаны: А = исходный Г, Б = исходный В, В = исходный А, Г = исходный Б
    expect(relabelExplanation(text, [3, 2, 0, 1])).toBe(
      "Вариант Б — это все проценты. Вариант Г перепутал пункты (4). Варианты В и Г выдуманы, поэтому А неверно. Сложить (Б) нельзя.",
    );
  });

  it("не трогает «В» и «А» в начале обычных фраз", () => {
    const text = "В среднем ставка даёт ноль. А платить или нет, решает собрание. В верном варианте есть числа.";
    expect(findLetterRefs(text, 4)).toEqual([]);
    expect(relabelExplanation(text, [3, 2, 1, 0])).toBe(text);
  });

  it("перечисление после «Вариант X»: «, Б — …, В принимает …»", () => {
    const text = "Вариант А учитывает только рост цены, Б — только дивиденд, В принимает 9 рублей за 9 процентов.";
    expect(findLetterRefs(text, 4).map((r) => r.letter)).toEqual(["А", "Б", "В"]);
  });

  it("во всех тестах блоков 1 и 2 после перемешивания буква ведёт на тот же вариант", () => {
    let refs = 0;
    for (const q of questions) {
      const e = q.explanation ?? "";
      const found = findLetterRefs(e, q.options.length);
      refs += found.length;
      for (let s = 0; s < 30; s++) {
        const order = optionOrder(`seed${s}:${q.id}`, q.options.length);
        const shown = order.map((i) => q.options[i]);
        const out = relabelExplanation(e, order);
        for (const r of found) {
          const before = q.options[OPTION_LETTERS.indexOf(r.letter as never)];
          const after = shown[OPTION_LETTERS.indexOf(out[r.index] as never)];
          expect(after, `${q.file} ${q.id}`).toBe(before);
        }
      }
    }
    expect(refs).toBeGreaterThan(40);
  });

  it("в разборах нет неузнанных ссылок на буквы", () => {
    // Оставшиеся одиночные А–Е допустимы только как «В …» / «А …» в начале фразы
    const leftovers: string[] = [];
    for (const q of questions) {
      const e = q.explanation ?? "";
      const refs = new Set(findLetterRefs(e, q.options.length).map((r) => r.index));
      for (const m of e.matchAll(/(?<![А-Яа-яЁёA-Za-z0-9])[А-Е](?![А-Яа-яЁёA-Za-z0-9])/g)) {
        if (refs.has(m.index!)) continue;
        const sentenceStart = m.index === 0 || /[.!?:]\s$/.test(e.slice(0, m.index));
        const ok = sentenceStart && /^[АВ] [а-яё«]/.test(e.slice(m.index!, m.index! + 3));
        if (!ok) leftovers.push(`${q.file} ${q.id}: …${e.slice(Math.max(0, m.index! - 20), m.index! + 20)}…`);
      }
    }
    expect(leftovers).toEqual([]);
  });
});

describe("экраны итогов тестов блока «Акции»", () => {
  const course = JSON.parse(fs.readFileSync(path.join(ROOT, "course.json"), "utf8"));

  it("не обещают открытия акций — открывается только то, что в course.json", () => {
    for (const f of ["tests/stocks-test.json", "exams/stocks.json"]) {
      const screen = files.find((x) => x.name === f)!.data.screen;
      expect(JSON.stringify(screen ?? {}), f).not.toMatch(/открыт[оаы]?\s+(ещё\s+)?\d+\s+акци/i);
    }
    const stocks = course.blocks.find((b: { slug: string }) => b.slug === "stocks");
    expect(stocks.unlocks).toEqual([expect.objectContaining({ type: "assetClass", assetClass: "BOND" })]);
  });
});
