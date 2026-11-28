// Импорт учебного контента от методиста: education/*.md → src/content/learning (формат — README там же).
//
//   pnpm content:import [папка с документами, по умолчанию education] [куда, по умолчанию src/content/learning]
//
// Что делает:
//  - уроки (текст + тест урока) → lessons/<slug>.md и tests/<slug>.json;
//  - тест блока → tests/<slug>.json, финальный тест → exams/<блок>.json;
//  - «Заметки редактору» и «Источники» → notes/<шаг>-<slug>.md (для методиста, ученику не показываются);
//  - паспорт, пометки «Визуал» и «Карточка внизу» ученику не попадают: визуал становится строкой
//    `::visual N`, а сам рисунок описывается вручную в visuals/<slug>.json;
//  - исправляет известные опечатки (список TYPOS ниже) и печатает отчёт.
// Проверки: в каждом вопросе ровно один верный ответ (✓) и есть разбор. Ошибки — с файлом и вопросом,
// при ошибке ничего не записывается.
// Повторный запуск безопасен: файлы пересобираются из документов, а то, что дописано руками,
// сохраняется — поля шапки урока (unlocks…), экран итогов теста (`screen`), visuals/ и quests/ не трогаются.
// Квесты скриптом не импортируются (quests/*.json — вручную), из их документов берутся только заметки.

import fs from "node:fs";
import path from "node:path";
import { learning } from "../src/config/economy";
import { loadCourse } from "../src/lib/learning/content";
import { splitFrontMatter } from "../src/lib/content/frontmatter";

const ROOT = process.cwd();
const SRC = path.resolve(ROOT, process.argv[2] ?? "education");
const OUT = path.resolve(ROOT, process.argv[3] ?? "src/content/learning");

type Kind = "lesson" | "test" | "exam" | "notes";
/** Документ шага: «Урок_2_1_…» или «Урок 2.2 …» (номер шага с точкой или подчёркиванием, не «2_11» вместо «2_1»). */
const doc = (prefix: string, step: string, slug: string, kind: Kind) => ({
  match: new RegExp(`^${prefix.replace(/ /g, "[ _]")}[ _]${step.replace(".", "[._]")}[ _]`),
  step,
  slug,
  kind,
});
/**
 * Какой документ во что превращается. Номер шага — для имени файла заметок.
 * Документы лежат по главам: education/chapter_01/, education/chapter_02/… (или прямо в education/).
 */
const DOCS: { match: RegExp; step: string; slug: string; kind: Kind }[] = [
  // Блок 1 «Деньги и инвестиции»
  doc("Урок", "1.1", "money-and-inflation", "lesson"),
  doc("Урок", "1.2", "why-invest", "lesson"),
  doc("Квест", "1.3", "first-10000", "notes"),
  doc("Урок", "1.4", "risk-and-return", "lesson"),
  doc("Тест", "1.5", "money-test", "test"),
  doc("Урок", "1.6", "where-to-buy", "lesson"),
  doc("Урок", "1.7", "investor-psychology", "lesson"),
  doc("Урок", "1.9", "strategy-and-rebalancing", "lesson"),
  doc("Финальный тест", "1.10", "money", "exam"),
  // Блок 2 «Акции»
  doc("Урок", "2.1", "what-are-stocks", "lesson"),
  doc("Урок", "2.2", "stock-types", "lesson"),
  doc("Урок", "2.3", "stock-risk-and-return", "lesson"),
  doc("Урок", "2.4", "choosing-stocks", "lesson"),
  doc("Тест", "2.5", "stocks-test", "test"),
  doc("Урок", "2.6", "advanced-metrics", "lesson"),
  doc("Квест", "2.7", "choosing-stocks-quest", "notes"),
  doc("Урок", "2.8", "when-to-sell", "lesson"),
  doc("Урок", "2.9", "economy-and-stocks", "lesson"),
  doc("Квест", "2.10", "rate-change-quest", "notes"),
  doc("Урок", "2.11", "reports-and-events", "lesson"),
  doc("Финальный тест", "2.12", "stocks", "exam"),
];

/** Очевидные опечатки: [как в документе, как надо]. Смысл не меняем. */
const TYPOS: [string, string][] = [
  ["принимают возде", "принимают везде"],
  ["тут не причём", "тут ни при чём"],
  ["По обществоведчески", "По-обществоведчески"],
  ["зарплаты не надевают за ними", "зарплаты не успевают за ними"],
  ["держать инфляцию возле 4%", "держать инфляцию около 4%"],
  ["По официальным данным, В России", "По официальным данным, в России"],
  ["будет посвящен скорее не конкретным", "будет посвящён не столько конкретным"],
  ["разобраться неспеша", "разобраться не спеша"],
  ["не вложивать", "не вкладывать"],
  ["а не вхолодую", "а не вхолодную"],
  ["где их ждут отдача", "где их ждёт отдача"],
  ["без него ещё будет хуже", "без него было бы ещё хуже"],
  ["Не вложивай в рынок", "Не вкладывай в рынок"],
  ["и тем больше занимаемые", "и тем более занятые"],
  ["разницы в вложениях", "разницы во вложениях"],
  ["Оба подхода существуют и не «хороший» или «плохой»", "Оба подхода существуют, и ни один из них не «хороший» и не «плохой»"],
  ["Твои деньги бы метались бы между ними пока цена акций не упала", "Деньги метались бы между ними, пока цена акций не упала бы"],
  ["из пустого правого верхнего угла карты", "из пустого левого верхнего угла карты"],
  ["а с ним и фразу о том", "с ним же связывают фразу о том"],
  ["Ровно этого и добивается разрыв Morningstar", "Ровно это и показывает разрыв Morningstar"],
  ["часто удобнее и дешёвая", "часто удобнее и дешевле"],
  ["Это ровно наоборот эффекту диспозиции", "Это ровно противоположно эффекту диспозиции"],
  ["План не выбивается в камень", "План не высечен в камне"],
  ["Взять тот же портфель:", "Возьмём тот же портфель:"],
  ["примерно − 0,9%", "примерно −0,9%"],
  ["Вырастут и по цифре, и покупательной способности", "Вырастут и по цифре, и по покупательной способности"],
  ["Что именно ребалансировка?", "Что из этого — ребалансировка?"],
  ["Что из этого это действительно разнообразие?", "Что из этого действительно разнообразие?"],
  ["это повод осторожности", "это повод для осторожности"],
  ["вес или качество продукта)\n", "вес или качество продукта).\n"],
  // Блок 2 «Акции»
  ["потому тут обещания есть", "поэтому тут обещания есть"],
  ["твои акции делённые на все акции", "твои акции, делённые на все акции"],
  ["главное что выручка растёт", "главное, что выручка растёт"],
  ["Чем меньше годов нужно", "Чем меньше лет нужно"],
  ["Вариант Г верит цене больше, чем бизнесу стоит.", "Вариант Г верит цене больше, чем бизнесу."],
  ["а не на задним числом придуманных объяснениях", "а не на объяснениях, придуманных задним числом"],
  ["с убытком в 10% и это честно", "с убытком в 10%, и это честно"],
  ["связь с ставкой", "связь со ставкой"],
  ["насколько вырос покупательная способность", "насколько выросла покупательная способность"],
  ["При допэмиссии новые акции продаются компании инвесторам", "При допэмиссии компания продаёт новые акции инвесторам"],
  // Меняет смысл: блок «Облигации» идёт после «Акций», облигации как способ занять — в уроке 2.1.
  ["(помнишь блок 3?)", "(помнишь урок 2.1?)"],
];

// ───────────── разбор документа ─────────────

type Section = { title: string; lines: string[] };

/** Разрезать по заголовкам заданного уровня (## или ###). */
function sections(lines: string[], level: 2 | 3): { head: string[]; parts: Section[] } {
  const re = level === 2 ? /^##\s+(.+?)\s*$/ : /^###\s+(.+?)\s*$/;
  const head: string[] = [];
  const parts: Section[] = [];
  for (const line of lines) {
    const m = line.match(re);
    if (m && !line.startsWith(level === 2 ? "###" : "####")) parts.push({ title: m[1], lines: [] });
    else if (parts.length) parts.at(-1)!.lines.push(line);
    else head.push(line);
  }
  return { head, parts };
}

/** Абзацы: блоки строк между пустыми строками. */
function paragraphs(lines: string[]) {
  const out: string[][] = [];
  let cur: string[] = [];
  for (const l of lines) {
    if (l.trim()) cur.push(l);
    else if (cur.length) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

const trimEmpty = (lines: string[]) => {
  const a = [...lines];
  while (a.length && !a[0].trim()) a.shift();
  while (a.length && !a.at(-1)!.trim()) a.pop();
  return a;
};

class ImportError extends Error {}

type Report = {
  typos: Map<string, number>;
  remarks: string[];
  visuals: { file: string; n: number; text: string }[];
  manual: string[];
};
const report: Report = { typos: new Map(), remarks: [], visuals: [], manual: [] };

function fixTypos(text: string, file: string) {
  let s = text;
  for (const [from, to] of TYPOS) {
    const n = s.split(from).length - 1;
    if (n > 0) {
      s = s.split(from).join(to);
      const key = `«${from.replace(/\n/g, "")}» → «${to.replace(/\n/g, "")}» (${file.normalize("NFC")})`;
      report.typos.set(key, (report.typos.get(key) ?? 0) + n);
    }
  }
  return s;
}

/** Пометки для редактора внутри текста: «(… см. заметки редактору.)» — убираем. */
function stripRemarks(text: string, file: string) {
  return text.replace(/\s*\((?:[^()]*?заметк[^()]*?)\)/gi, (m) => {
    report.remarks.push(`${file}: убрано «${m.trim()}»`);
    return "";
  });
}

// ───────────── вопросы ─────────────

type Question = { id: string; text: string; options: string[]; correct: number; explanation: string };

const LETTERS = ["А", "Б", "В", "Г"];

function parseQuestions(lines: string[], file: string): Question[] {
  const { parts } = sections(lines, 3);
  const qs = parts.filter((p) => /^Вопрос\s+\d+/.test(p.title));
  if (qs.length === 0) throw new ImportError(`${file}: не нашёл вопросов («### Вопрос N. …»)`);
  const errors: string[] = [];
  const out = qs.map((p, i) => {
    const title = p.title.replace(/^Вопрос\s+\d+\.?\s*/, "").trim();
    const where = `${file}, вопрос ${i + 1} «${title}»`;
    const options: string[] = [];
    let correct = -1;
    let marks = 0;
    const text: string[] = [];
    const expl: string[] = [];
    let mode: "text" | "options" | "expl" = "text";
    for (const raw of p.lines) {
      const line = raw.trim();
      if (!line) continue;
      const opt = line.match(/^[-*]\s+([А-Г])[.)]\s+(.+)$/);
      const exp = line.match(/^\*\*Разбор:?\*\*:?\s*(.*)$/);
      const txt = line.match(/^\*\*Текст:?\*\*:?\s*(.*)$/);
      if (opt && mode !== "expl") {
        mode = "options";
        let t = opt[2].trim();
        if (/✓/.test(t)) {
          marks++;
          correct = options.length;
          t = t.replace(/\s*✓(?:\s*верный)?\s*$/, "").replace(/\s*✓\s*/, " ").trim();
        }
        if (opt[1] !== LETTERS[options.length]) errors.push(`${where}: варианты должны идти по порядку А, Б, В, Г (встретил «${opt[1]}»)`);
        options.push(t);
      } else if (exp) {
        mode = "expl";
        if (exp[1]) expl.push(exp[1]);
      } else if (mode === "expl") {
        expl.push(line);
      } else if (txt) {
        text.push(txt[1]);
      } else if (mode === "text") {
        text.push(line);
      }
    }
    if (marks !== 1) errors.push(`${where}: верный ответ (✓) должен быть ровно один, сейчас ${marks}`);
    if (options.length < 3 || options.length > 4) errors.push(`${where}: вариантов должно быть 3 или 4, сейчас ${options.length}`);
    if (expl.length === 0) errors.push(`${where}: нет разбора («**Разбор:** …»)`);
    const qText = text.length ? text.join(" ") : title;
    return {
      id: `q${i + 1}`,
      text: fixTypos(qText, file),
      options: options.map((o) => fixTypos(o, file)),
      correct,
      explanation: fixTypos(expl.join(" "), file),
    };
  });
  if (errors.length) throw new ImportError(errors.join("\n"));
  return out;
}

// ───────────── урок ─────────────

function cardTitle(raw: string) {
  const m = raw.match(/«([^»]+)»(.*)$/);
  if (!m) return { title: raw.trim(), suffix: "" };
  let suffix = m[2].replace(/\(.*?\)/g, "").replace(/в конце урока/, "").trim();
  suffix = suffix.replace(/^[:.\-—]\s*/, "").trim();
  return { title: m[1], suffix: suffix ? suffix[0].toUpperCase() + suffix.slice(1) : "" };
}

/** Строки текста экрана: визуалы → `::visual N`, карточки-цитаты → `::: card`. */
function convertLines(lines: string[], file: string, visualCounter: { n: number }) {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^>\s/.test(line)) {
      // вся цитата
      const quote = [line.replace(/^>\s?/, "")];
      while (i + 1 < lines.length && /^>/.test(lines[i + 1])) quote.push(lines[++i].replace(/^>\s?/, ""));
      const joined = quote.join(" ").trim();
      const vis = joined.match(/^\*\*Визуал[^*]*\*\*\s*(.*)$/);
      const card = joined.match(/^\*\*Карточка\s+([^*]+?):?\*\*:?\s*(.*)$/);
      if (vis) {
        visualCounter.n++;
        report.visuals.push({ file, n: visualCounter.n, text: vis[1] });
        out.push(`::visual ${visualCounter.n}`);
      } else if (card) {
        const { title, suffix } = cardTitle(card[1]);
        out.push(`::: card ${title}`);
        if (suffix) out.push(`**${suffix}**`, "");
        out.push(stripRemarks(card[2], file), ":::");
      } else {
        out.push(...quote.map((q) => `> ${q}`));
      }
      continue;
    }
    out.push(line);
  }
  return out;
}

/** Таблица «Термин | По-простому» → список «**термин** — определение». */
function glossary(lines: string[]) {
  const rows = lines.filter((l) => /^\|/.test(l.trim())).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
  const lower = (t: string) => (t && t[1] !== t[1]?.toUpperCase() ? t[0].toLowerCase() + t.slice(1) : t);
  return rows.slice(2).filter((r) => r[0]).map((r) => `- **${r[0]}** — ${lower(r[1])}`);
}

function convertLesson(source: string, file: string, slug: string) {
  const lines = source.split(/\r?\n/);
  const { parts } = sections(lines, 2);
  const passport = parts.find((p) => /^Паспорт/.test(p.title));
  const screens = parts.find((p) => /^Экраны урока/.test(p.title));
  const test = parts.find((p) => /^Тест по уроку/.test(p.title));
  const summary = parts.find((p) => /^Итог/.test(p.title));
  if (!screens) throw new ImportError(`${file}: нет раздела «## Экраны урока»`);
  if (!test) throw new ImportError(`${file}: нет раздела «## Тест по уроку»`);

  let title = (lines[0].match(/«(.+)»/) ?? [])[1] ?? "";
  const body: string[] = [];
  const visualCounter = { n: 0 };
  const sub = sections(screens.lines, 3);
  for (const s of sub.parts) {
    const t = s.title;
    if (/^Шапка/.test(t)) {
      for (const l of s.lines) {
        const m = l.match(/\*\*Заголовок:\*\*\s*(.+)$/);
        if (m) title = m[1].trim();
      }
      // Визуал шапки: «> **Визуал:** …» или строка «- **Визуал:**» и цитата под ней (блок 2).
      const head: string[] = [];
      let visualMark = false;
      for (const l of s.lines) {
        if (/^(?:[-*]\s+)?\*\*Визуал[^*]*\*\*\s*$/.test(l.trim())) visualMark = true;
        else if (/^>/.test(l)) {
          head.push(visualMark ? l.replace(/^>\s?/, "> **Визуал:** ") : l);
          visualMark = false;
        }
      }
      body.push(...convertLines(head, file, visualCounter), "");
      continue;
    }
    if (/^Карточка внизу/.test(t)) continue;
    const content = convertLines(trimEmpty(s.lines), file, visualCounter);
    const card = t.match(/^Карточка\s+(.+)$/);
    const subtitle = t.match(/^Подзаголовок(?:\s+\d+)?:\s*(.+)$/) ?? t.match(/^\d+\.\s+(.+)$/);
    if (/^Лайфхак$/.test(t)) {
      body.push("::: card Лайфхак", ...content, ":::", "");
    } else if (card) {
      const { title: ct, suffix } = cardTitle(card[1]);
      body.push(`::: card ${ct}`);
      if (suffix) body.push(`**${suffix}**`, "");
      body.push(...content, ":::", "");
    } else if (/^(Вступление|Предисловие|Про валюту)$/.test(t)) {
      body.push(...content, "");
    } else {
      body.push(`## ${subtitle ? subtitle[1] : t}`, "", ...content, "");
    }
  }

  // Итог: «Что запомнить», словарик, мостик
  let bridge = "";
  const notesExtra: string[] = [];
  if (summary) {
    for (const s of sections(summary.lines, 3).parts) {
      if (/^Итоговая карточка/.test(s.title)) {
        const { title: ct } = cardTitle(s.title);
        body.push(`::: card ${/«/.test(s.title) ? ct : "Что запомнить"}`, ...trimEmpty(s.lines), ":::", "");
      } else if (/^Словарик/.test(s.title)) {
        body.push("::: card Словарик", ...glossary(s.lines), ":::", "");
      } else if (/^Мостик/.test(s.title)) {
        // Абзацы; список «- **Подпись шага:** … / - **Текст для карточки:** …» (блок 2) — по пунктам.
        const items = paragraphs(s.lines).flatMap((p) => (p.every((l) => /^[-*]\s/.test(l)) ? p.map((l) => [l]) : [p]));
        for (const p of items) {
          const joined = p.join(" ").trim().replace(/^[-*]\s+/, "");
          const m = joined.match(/^\*\*Текст(?: для карточки)?:\*\*\s*(.+)$/) ?? joined.match(/^>\s*(.+)$/);
          if (m && !bridge) bridge = m[1].replace(/^>\s*/, "").trim();
          if (/^\*\*Связь с практикой/.test(joined)) notesExtra.push(joined);
        }
      }
    }
  }

  const minutesMatch = passport?.lines.join("\n").match(/\|\s*Время\s*\|[^|\n]*?(\d+)(?:[–-](\d+))?\s*мин/);
  const minutes = minutesMatch ? Number(minutesMatch[2] ?? minutesMatch[1]) : undefined;
  const text = fixTypos(stripRemarks(body.join("\n").replace(/\n{3,}/g, "\n\n").trim(), file), file);
  return {
    title: fixTypos(title, file),
    minutes,
    bridge: bridge ? fixTypos(bridge, file) : undefined,
    body: text,
    questions: parseQuestions(test.lines, file),
    notesExtra,
    visuals: visualCounter.n,
    slug,
  };
}

// ───────────── заметки ─────────────

function extractNotes(source: string, file: string, extra: string[] = []) {
  const lines = source.split(/\r?\n/);
  const { parts } = sections(lines, 2);
  const keep = parts.filter((p) => /Заметки|Источники/.test(p.title));
  const out: string[] = [];
  for (const p of keep) out.push(`## ${p.title.replace(/^\d+\.\s*/, "")}`, "", ...trimEmpty(p.lines), "");
  if (extra.length) out.push("## Из раздела «Итог»", "", ...extra, "");
  return fixTypos(out.join("\n").trim(), file);
}

/** Заголовок документа без «— наполнение»: «Урок 1.1 «Деньги и инфляция»». */
function docTitle(source: string) {
  return (source.split(/\r?\n/)[0] ?? "").replace(/^#\s*/, "").replace(/\s*—\s*наполнение\s*$/, "").trim();
}

// ───────────── запись ─────────────

const writes: { file: string; content: string }[] = [];
const write = (file: string, content: string) => writes.push({ file, content: content.endsWith("\n") ? content : `${content}\n` });

function readJson(file: string): Record<string, unknown> {
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
}

/** Поля шапки урока, дописанные руками (unlocks, unlockMessage…), сохраняем. */
function existingMeta(file: string): Record<string, string> {
  if (!fs.existsSync(file)) return {};
  try {
    return splitFrontMatter(fs.readFileSync(file, "utf8"), file).meta;
  } catch {
    return {};
  }
}

function frontmatter(meta: Record<string, string | number | undefined>) {
  const lines = Object.entries(meta)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `${k}: ${String(v).replace(/\n/g, " ")}`);
  return `---\n${lines.join("\n")}\n---\n`;
}

function main() {
  if (!fs.existsSync(SRC)) throw new ImportError(`Нет папки ${SRC}`);
  // Документы глав (education/chapter_XX/) и, для совместимости, прямо из education/.
  const files: { name: string; file: string }[] = [];
  const collect = (dir: string) => {
    for (const f of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, f);
      if (fs.statSync(full).isDirectory()) {
        if (dir === SRC && /^chapter_\d+$/.test(f)) collect(full);
      } else if (f.endsWith(".md")) files.push({ name: f.normalize("NFC"), file: full });
    }
  };
  collect(SRC);
  const errors: string[] = [];
  let lessons = 0;
  let questions = 0;

  for (const doc of DOCS) {
    const found = files.filter((f) => doc.match.test(f.name));
    if (found.length !== 1) {
      errors.push(found.length ? `Для шага ${doc.step} несколько документов: ${found.map((f) => f.name).join(", ")}` : `Не нашёл документ для шага ${doc.step} (${doc.match})`);
      continue;
    }
    const { file, name: short } = found[0];
    const source = fs.readFileSync(file, "utf8");
    try {
      if (doc.kind === "lesson") {
        const l = convertLesson(source, short, doc.slug);
        const mdFile = path.join(OUT, "lessons", `${doc.slug}.md`);
        const manual = existingMeta(mdFile);
        delete manual.title;
        delete manual.minutes;
        delete manual.bridge;
        write(mdFile, `${frontmatter({ title: l.title, minutes: l.minutes, bridge: l.bridge, ...manual })}\n${l.body}\n`);
        const testFile = path.join(OUT, "tests", `${doc.slug}.json`);
        write(testFile, JSON.stringify({ ...readJson(testFile), questions: l.questions }, null, 2));
        write(path.join(OUT, "notes", `${doc.step}-${doc.slug}.md`), `# Заметки редактору · ${docTitle(source)}\n\n${extractNotes(source, short, l.notesExtra)}`);
        lessons++;
        questions += l.questions.length;
      } else if (doc.kind === "test" || doc.kind === "exam") {
        const { parts } = sections(source.split(/\r?\n/), 2);
        const qPart = parts.find((p) => /Вопросы/.test(p.title));
        if (!qPart) throw new ImportError(`${short}: нет раздела «## 2. Вопросы»`);
        const qs = parseQuestions(qPart.lines, short);
        const target = path.join(OUT, doc.kind === "exam" ? "exams" : "tests", `${doc.slug}.json`);
        const prev = readJson(target);
        if (!prev.screen) report.manual.push(`${path.relative(OUT, target)}: экран итогов (screen) — перенести руками из раздела «Экран результата»`);
        write(target, JSON.stringify({ ...prev, questions: qs }, null, 2));
        write(path.join(OUT, "notes", `${doc.step}-${doc.slug}.md`), `# Заметки редактору · ${docTitle(source)}\n\n${extractNotes(source, short)}`);
        questions += qs.length;
      } else {
        write(path.join(OUT, "notes", `${doc.step}-${doc.slug}.md`), `# Заметки редактору · ${docTitle(source)}\n\n${extractNotes(source, short)}`);
      }
    } catch (e) {
      if (e instanceof ImportError) errors.push(e.message);
      else throw e;
    }
  }

  if (errors.length) {
    console.error(`Импорт остановлен, ничего не записано:\n${errors.flatMap((e) => e.split("\n")).map((e) => `  ✗ ${e}`).join("\n")}`);
    process.exit(1);
  }

  for (const w of writes) {
    fs.mkdirSync(path.dirname(w.file), { recursive: true });
    fs.writeFileSync(w.file, w.content);
  }

  // Визуалы без описания в visuals/<slug>.json
  const missing = report.visuals.filter((v) => {
    v.file = v.file.normalize("NFC");
    const slug = DOCS.find((d) => d.match.test(v.file))!.slug;
    const data = readJson(path.join(OUT, "visuals", `${slug}.json`));
    return !(String(v.n) in data);
  });

  console.log(`Импортировано: уроков ${lessons}, вопросов ${questions}, файлов записано ${writes.length}.`);
  if (report.typos.size) {
    console.log("Исправлены опечатки:");
    for (const [k, n] of report.typos) console.log(`  · ${k}${n > 1 ? ` ×${n}` : ""}`);
  }
  if (report.remarks.length) console.log(`Пометки для редактора убраны из текста:\n${report.remarks.map((r) => `  · ${r}`).join("\n")}`);
  console.log(`Визуалов: ${report.visuals.length}, без рисунка в visuals/: ${missing.length}`);
  for (const v of missing) console.log(`  · ${v.file} №${v.n}: ${v.text.slice(0, 100)}…`);
  if (report.manual.length) console.log(`Нужно руками:\n${report.manual.map((r) => `  · ${r}`).join("\n")}`);

  try {
    loadCourse(learning.lessonTest.questions, OUT);
    console.log("Проверка курса (course.json и все файлы): ок.");
  } catch (e) {
    console.log(`Проверка курса не прошла:\n${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  }
}

try {
  main();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
