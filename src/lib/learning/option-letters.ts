import { createHash } from "node:crypto";

/** Буквы вариантов на экране: позиция 0 — «А», 1 — «Б»… */
export const OPTION_LETTERS = ["А", "Б", "В", "Г", "Д", "Е"] as const;

/**
 * Порядок вариантов в попытке: order[k] — исходный индекс варианта, показанного k-м.
 * Детерминирован по ключу (`<attemptId>:<questionId>`), чтобы разбор при ответе и после теста
 * видел тот же порядок, что и игрок, без хранения порядка в БД.
 */
export function optionOrder(key: string, n: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  let pool = Buffer.alloc(0);
  let round = 0;
  let pos = 0;
  const next = () => {
    if (pos + 4 > pool.length) {
      pool = createHash("sha256").update(`${key}#${round++}`).digest();
      pos = 0;
    }
    const v = pool.readUInt32BE(pos);
    pos += 4;
    return v;
  };
  for (let i = n - 1; i > 0; i--) {
    const j = next() % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

const L = "[А-Е]";
const NOT_LETTER = "(?<![А-Яа-яЁёA-Za-z0-9])";
const END = "(?![А-Яа-яЁёA-Za-z0-9])";
/** «Вариант Г», «варианты А и Б», «в варианте Г». */
const ANCHOR = new RegExp(`${NOT_LETTER}[Вв]ариант(?:ы|е|а|ов|ом)?\\s+(${L})${END}`, "g");

export type LetterRef = { index: number; letter: string };

/**
 * Ссылки на буквы вариантов в разборе. Узнаём только однозначные формы:
 * - «Вариант Г», «в варианте Г»;
 * - буква в скобках: «(В)»;
 * - буква перед тире: «А — паника, Б — …»;
 * - буква после строчного слова перед «неверно»: «поэтому Г неверно» (но не «В верном варианте»);
 * - в предложении, где уже была ссылка «Вариант X», — буква после «, », « а », « и », « или »
 *   и перед строчным словом или тире: «Вариант А …, Б — …, В принимает …», «Варианты А и Б».
 * «А» и «В» в начале обычных фраз («В среднем…», «А платить…») не трогаем.
 */
export function findLetterRefs(text: string, count: number): LetterRef[] {
  const allowed = new Set(OPTION_LETTERS.slice(0, count));
  const found = new Map<number, string>();
  const add = (index: number, letter: string) => {
    if (allowed.has(letter as (typeof OPTION_LETTERS)[number])) found.set(index, letter);
  };

  for (const m of text.matchAll(ANCHOR)) add(m.index! + m[0].length - 1, m[1]);
  for (const m of text.matchAll(new RegExp(`\\((${L})\\)`, "g"))) add(m.index! + 1, m[1]);
  for (const m of text.matchAll(new RegExp(`${NOT_LETTER}(${L}) —`, "g"))) add(m.index!, m[1]);
  for (const m of text.matchAll(new RegExp(`(?<=[а-яё] )(${L}) (?:не)?верн`, "g"))) add(m.index!, m[1]);

  // Продолжения перечисления в предложении со ссылкой «Вариант X»
  const sentences = text.split(/(?<=[.!?])\s+(?=[А-ЯЁ«])/);
  let offset = 0;
  for (const s of sentences) {
    const start = text.indexOf(s, offset);
    offset = start + s.length;
    ANCHOR.lastIndex = 0;
    const anchor = ANCHOR.exec(s);
    if (!anchor) continue;
    const re = new RegExp(`(?:, | а | и | или )(${L})(?= [а-яё—])`, "g");
    re.lastIndex = anchor.index;
    for (const m of s.matchAll(re)) {
      if (m.index! < anchor.index) continue;
      add(start + m.index! + m[0].length - 1, m[1]);
    }
  }
  return [...found].sort((a, b) => a[0] - b[0]).map(([index, letter]) => ({ index, letter }));
}

/** Подставить в разбор буквы, под которыми варианты показаны игроку (order — из optionOrder). */
export function relabelExplanation(text: string, order: number[]): string {
  const shownAt = new Map<number, number>(order.map((canon, k) => [canon, k]));
  let out = text;
  for (const ref of findLetterRefs(text, order.length).reverse()) {
    const canon = OPTION_LETTERS.indexOf(ref.letter as (typeof OPTION_LETTERS)[number]);
    const shown = shownAt.get(canon);
    if (shown === undefined) continue;
    out = out.slice(0, ref.index) + OPTION_LETTERS[shown] + out.slice(ref.index + 1);
  }
  return out;
}
