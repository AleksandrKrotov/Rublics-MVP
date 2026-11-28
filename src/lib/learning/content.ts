// Загрузка и проверка учебного контента из src/content/learning (markdown + JSON).
// Используется seed'ом (контент → БД), скриптом импорта и юнит-тестом. Ошибки — понятным текстом с именем файла.
// Формат описан в src/content/learning/README.md.

import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { check, ContentError, splitFrontMatter } from "../content/frontmatter"; // относительный путь: файл грузит и seed

export const CONTENT_DIR = path.resolve(process.cwd(), "src/content/learning");

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: латиница, цифры и дефис");
const assetClass = z.enum(["BOND", "FUTURE", "CURRENCY"]);
const short = (max: number) => z.string().min(1).max(max);

// ── course.json ──

const unlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("block"), block: slug, title: short(80), text: short(160) }),
  z.object({ type: z.literal("practice"), title: short(80), text: short(160) }),
  z.object({ type: z.literal("assetClass"), assetClass, title: short(80), text: short(160) }),
]);
export type CourseUnlock = z.infer<typeof unlockSchema>;

const stepSchema = z
  .object({
    slug,
    kind: z.enum(["lesson", "test", "quest"]),
    /** Для шагов «Скоро» (контента ещё нет) — название из плана методиста. */
    title: short(100).optional(),
    soon: z.boolean().default(false),
  })
  .refine((s) => !s.soon || s.title, { message: "у шага «Скоро» нужно название (title)" });

const courseSchema = z.object({
  blocks: z
    .array(
      z.object({
        slug,
        title: short(80),
        subtitle: z.string().max(160).optional(),
        steps: z.array(stepSchema).min(1),
        /** Финальный тест блока (файл exams/<slug>.json). soon — в плане, вопросов ещё нет. */
        exam: z.object({ title: short(80).default("Финальный тест"), soon: z.boolean().default(false) }).optional(),
        /** Что открывает сданный финальный тест — список «Что открылось» на экране итогов. */
        unlocks: z.array(unlockSchema).default([]),
      }),
    )
    .min(1),
});

// ── урок ──

const frontmatterSchema = z.object({
  title: short(100),
  minutes: z.coerce.number().int().min(1).max(60).optional(),
  unlocks: assetClass.optional(),
  unlockMessage: short(300).optional(),
  /** Мостик к следующему шагу — на экране итогов теста урока. */
  bridge: short(400).optional(),
});

// ── визуалы урока (visuals/<slug>.json): номер из строки `::visual N` → рисунок ──

const tone = z.enum(["red", "green", "violet", "gray", "ink"]).optional();
const visualBase = { title: z.string().max(120).optional(), caption: z.string().max(300).optional(), note: z.string().max(200).optional(), hero: z.boolean().optional() };
const visualSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("bars"),
    ...visualBase,
    /** Горизонтальная линия-ориентир (например, «Твоё начало» на 10 000). */
    baseline: z.object({ value: z.number(), label: short(60) }).optional(),
    items: z.array(z.object({ label: short(80), value: z.number(), display: short(40), sub: z.string().max(80).optional(), tone })).min(2).max(6),
  }),
  z.object({
    type: z.literal("change"),
    ...visualBase,
    items: z.array(z.object({ label: short(60), from: short(30), to: short(30), tone })).min(1).max(4),
  }),
  z.object({
    type: z.literal("cards"),
    ...visualBase,
    badge: z.string().max(40).optional(),
    items: z.array(z.object({ title: short(80), text: z.string().max(120).optional(), icon: z.string().max(30).optional(), tone })).min(2).max(6),
  }),
  z.object({
    type: z.literal("flow"),
    ...visualBase,
    cycle: z.boolean().optional(),
    center: z.string().max(120).optional(),
    items: z.array(z.object({ title: short(80), text: z.string().max(120).optional(), tone })).min(2).max(10),
  }),
  z.object({
    type: z.literal("compare"),
    ...visualBase,
    middle: z.string().max(60).optional(),
    columns: z.array(z.object({ title: short(80), items: z.array(short(120)).min(1).max(6), tone })).length(2),
  }),
  z.object({
    type: z.literal("lines"),
    ...visualBase,
    labels: z.array(z.string().max(20)).min(2).max(12),
    series: z.array(z.object({ name: short(40), values: z.array(z.number()).min(2).max(12), tone })).min(1).max(3),
  }),
  z.object({
    type: z.literal("scatter"),
    ...visualBase,
    x: short(40),
    y: short(40),
    points: z.array(z.object({ label: short(40), x: z.number().min(0).max(1), y: z.number().min(0).max(1) })).min(1).max(6),
    zone: z.object({ label: short(80), x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional(),
  }),
]);
export type Visual = z.infer<typeof visualSchema>;
const visualsSchema = z.record(z.string().regex(/^\d+$/), visualSchema);

// ── вопросы, экран итогов теста ──

const questionSchema = z
  .object({
    id: slug,
    text: short(800),
    tag: z.enum(["theory", "chart"]).default("theory"),
    image: z.string().regex(/^\/learning\/[\w./-]+$/, "картинка — путь от /learning/").optional(),
    options: z.array(short(300)).min(3).max(4),
    /** Номер верного варианта, с 0. */
    correct: z.number().int().min(0),
    explanation: short(1500),
  })
  .refine((q) => q.correct < q.options.length, { message: "correct — номер варианта (с 0), такого варианта нет" });

const resultText = z.object({ title: short(120), text: short(400) });
const screenSchema = z.object({
  /** Тексты экрана итогов. {correct}, {total}, {need} подставляются. perfect — все ответы верные. */
  result: z.object({ perfect: resultText.optional(), passed: resultText, failed: resultText }),
  /** «Что повторить»: показываются темы, где были ошибки. steps — шаги дорожки (slug) для ссылок. */
  hints: z.array(z.object({ questions: z.array(slug).min(1), text: short(200), steps: z.array(slug).min(1) })).default([]),
  /** Сколько тем показывать (с наибольшим числом ошибок). Без поля — все. */
  maxHints: z.number().int().min(1).optional(),
  /** Перемешивать и порядок вопросов (а не только вариантов). */
  shuffleQuestions: z.boolean().default(false),
});
export type TestScreen = z.infer<typeof screenSchema>;

const testSchema = z.object({ questions: z.array(questionSchema).min(1), screen: screenSchema.optional() });

// ── квесты (quests/<slug>.json) ──

const choiceQuestSchema = z.object({
  type: z.literal("choice"),
  badge: short(40),
  title: short(80),
  description: short(500),
  rounds: z
    .array(
      z.object({
        label: short(60),
        title: short(100),
        text: short(800),
        question: short(200),
        options: z
          .array(z.object({ text: short(200), grade: short(40), best: z.boolean().default(false), why: short(400) }))
          .min(2)
          .max(4)
          .refine((o) => o.filter((x) => x.best).length === 1, { message: "в раунде ровно один лучший вариант (best: true)" }),
        summary: short(600),
      }),
    )
    .min(1)
    .max(6),
  /** Итог по числу лучших вариантов: берётся первый, где best >= min. */
  results: z.array(z.object({ min: z.number().int().min(0), medal: z.enum(["gold", "silver", "bronze"]), title: short(80), text: short(400) })).min(1),
  rewind: z
    .object({
      title: short(120),
      text: short(300),
      columns: z.array(short(40)).length(2),
      rows: z.array(z.object({ label: short(30), values: z.array(z.number()).length(2) })).min(2).max(6),
      caption: short(400),
      takeaway: short(300),
    })
    .optional(),
  nextTime: z.object({ title: short(100), items: z.array(short(200)).min(1), text: short(300) }).optional(),
  bridge: z.string().max(400).optional(),
});

// «Квест-сцены» (1.8, 2.7, 2.10): сцены с выбором, учебный портфель из одной или нескольких бумаг,
// советы другу, итоги и «А если бы…». Логика — src/lib/learning/quest-scenes.ts.

/** Бумаги, в которые идёт покупка: номера из assets (поровну между ними) или "held" — те, что уже есть. */
const targets = z.union([z.array(z.number().int().min(0)).min(1), z.literal("held")]).optional();
const action = z.discriminatedUnion("t", [
  z.object({ t: z.literal("none") }),
  /** Купить на все свободные деньги (from: "any" — вместе со вкладом). */
  z.object({ t: z.literal("all"), assets: targets, from: z.enum(["cash", "any"]).optional() }),
  /** Купить на сумму v. */
  z.object({ t: z.literal("amt"), v: z.number().positive(), assets: targets }),
  /** Занять v и купить на все деньги. */
  z.object({ t: z.literal("borrowAll"), v: z.number().positive(), assets: targets }),
  /** Занять v и купить на эти v. */
  z.object({ t: z.literal("borrow"), v: z.number().positive(), assets: targets }),
  /** Заплатить v «за сигналы» и купить на все деньги. */
  z.object({ t: z.literal("fee"), v: z.number().positive(), assets: targets }),
  /** Довести позицию бумаги asset до суммы v (докупить или продать лишнее). */
  z.object({ t: z.literal("target"), v: z.number().nonnegative(), asset: z.number().int().min(0).optional() }),
  /** Отложить v на покупку акций (дальше — split). */
  z.object({ t: z.literal("budget"), v: z.number().positive() }),
  /** Купить на отложенное (budget) в долях w по бумагам; остаток вернётся в свободные. */
  z.object({ t: z.literal("split"), w: z.array(z.number().nonnegative()).min(1) }),
  /** Продать все бумаги (или только assets). */
  z.object({ t: z.literal("sell"), assets: z.array(z.number().int().min(0)).min(1).optional() }),
  /** Положить на вклад: без v — продать всё и положить всё; с v — сначала продать sell (если бумаг хватает), иначе свободные и пропорционально бумаги. */
  z.object({ t: z.literal("deposit"), v: z.number().positive().optional(), sell: z.array(z.number().int().nonnegative()).optional() }),
]);
export type SceneAction = z.infer<typeof action>;

const verdict = z.enum(["best", "ok", "trap"]);
const scenesQuestSchema = z.object({
  type: z.literal("scenes"),
  title: short(80),
  description: z.array(short(500)).min(1),
  coverChat: z.array(short(60)).max(6).default([]),
  note: short(200),
  /** Бумаги: цены — до первой сцены и в день каждой сцены (последняя — цена на день итогов). */
  assets: z
    .array(
      z.object({
        ticker: short(12),
        name: short(40),
        /** Короткое название в падежах: «Лупа», «в Лупе», «акций Лупы». */
        short: short(30),
        in: short(30).optional(),
        of: short(30).optional(),
        prices: z.array(z.number().positive()).min(3),
      }),
    )
    .min(1)
    .max(4),
  /** Старт: свободные деньги и, если есть, бумаги (по ценам до первой сцены). */
  start: z.object({ cash: z.number().nonnegative(), shares: z.array(z.number().int().nonnegative()).optional() }),
  finalDay: z.number().int().positive(),
  /** Сцена «самого страшного дня» (номер с 1) — в итогах. */
  worstScene: z.number().int().min(1),
  /** Счётчик лучших решений: «❄ Хладнокровие», «✓ Расчёт». */
  counter: z.object({ name: short(30), icon: short(4) }),
  labels: z
    .object({
      debt: short(40).default("Долг"),
      extra: short(40).default("Заплачено"),
      extraFinal: short(40).optional(),
      budget: short(40).default("Отложено на акции"),
      worst: short(40).default("Самый страшный день"),
    })
    .default({ debt: "Долг", extra: "Заплачено", budget: "Отложено на акции", worst: "Самый страшный день" }),
  /** Вклад: простые проценты в конце срока; в стоимость счёта входит без процентов. */
  deposit: z.object({ label: short(30), rate: z.number().positive().max(1), months: z.number().int().positive(), payDay: z.number().int().positive() }).optional(),
  /** Деньги с датой (поездка, взнос): хватает ли их в итогах. */
  goal: z.object({ label: short(30), amount: z.number().positive(), day: z.number().int().positive() }).optional(),
  colors: z.record(z.string(), z.string().regex(/^#[0-9a-fA-F]{6}$/)).default({}),
  scenes: z
    .array(
      z.object({
        day: z.number().int().nonnegative(),
        title: short(40),
        delta: short(60),
        up: z.boolean(),
        /** Совет другому (решение не меняет твой счёт). */
        advice: z.object({ who: short(30), initial: short(2) }).optional(),
        /** Плашка сцены вместо «Твоё решение» / «Совет: …» и подпись над счётом. */
        label: short(40).optional(),
        accountNote: short(80).optional(),
        /** Итог этой сцены отдельной карточкой на экране итогов (текст — outcome варианта). */
        recap: z.object({ title: short(60), note: short(300) }).optional(),
        source: short(60),
        help: short(200),
        question: short(200),
        /** Справка перед чатом (цифры компаний). */
        brief: z.array(short(300)).max(5).optional(),
        chat: z.array(z.tuple([short(40), short(300)])).min(1),
        /** Порядок вариантов на экране (номера из options). */
        order: z.array(z.number().int().min(0)),
        options: z
          .array(
            z.object({
              text: short(300),
              verdict,
              trap: z.string().max(80),
              action,
              reaction: short(300),
              why: short(700),
              outcome: z.string().max(300).optional(),
              /** Текст, если купить было не на что. */
              noCash: short(120).optional(),
            }),
          )
          .min(2)
          .max(4)
          .refine((o) => o.filter((x) => x.verdict === "best").length === 1, { message: "в сцене ровно одно лучшее решение" }),
      }),
    )
    .min(1),
  whatIf: z.object({
    title: short(100).optional(),
    text: short(300).optional(),
    /** Подписи столбцов (по умолчанию — цена и «так вышло»). */
    labels: z.array(short(30)).length(3).optional(),
    /** Три набора цен на день итогов: число (одна бумага) или цены по бумагам. */
    prices: z.array(z.union([z.number().positive(), z.array(z.number().positive()).min(1)])).length(3),
    rows: z
      .array(
        z.object({
          name: short(80),
          you: z.boolean().optional(),
          shares: z.union([z.number(), z.array(z.number())]).default(0),
          cash: z.number().default(0),
          deposit: z.number().default(0),
          debt: z.number().default(0),
        }),
      )
      .min(2),
    honest: short(600),
    /** Дополнительные таблицы (например, «при другой ставке»). */
    tables: z.array(z.object({ title: short(120), head: z.array(short(40)).min(2).max(6), rows: z.array(z.array(short(40)).min(2).max(6)).min(1).max(6), note: short(300).optional() })).optional(),
  }),
  /** Итог по числу лучших решений: первый, где best <= max. */
  tiers: z.array(z.object({ max: z.number().int().min(0), name: short(60), text: short(400), tone: z.enum(["green", "violet", "red"]) })).min(1),
  adviceTitle: short(60).optional(),
  adviceNote: short(300).optional(),
  noTraps: short(300),
  takeaways: z.array(z.object({ title: short(80), text: short(200) })).min(1),
  bridge: z.string().max(400).optional(),
});

const questSchema = z.discriminatedUnion("type", [choiceQuestSchema, scenesQuestSchema]);
export type ChoiceQuest = z.infer<typeof choiceQuestSchema>;
export type ScenesQuest = z.infer<typeof scenesQuestSchema>;
export type Quest = z.infer<typeof questSchema>;

// ── итоговые типы ──

export type ContentQuestion = z.infer<typeof questionSchema>;
export type ContentStep = {
  slug: string;
  kind: "lesson" | "test" | "quest";
  title: string;
  soon: boolean;
  minutes?: number;
  unlocks?: z.infer<typeof assetClass>;
  unlockMessage?: string;
  bridge?: string;
  body: string;
  visuals: Record<string, Visual>;
  questions: ContentQuestion[];
  screen?: TestScreen;
  quest?: Quest;
};
export type ContentBlock = {
  slug: string;
  title: string;
  subtitle?: string;
  order: number;
  steps: ContentStep[];
  exam: { title: string; soon: boolean; questions: ContentQuestion[]; screen?: TestScreen } | null;
  unlocks: CourseUnlock[];
};

export { ContentError };

function readJson(file: string) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
  } catch (e) {
    throw new ContentError(`${file}: не читается как JSON — ${e instanceof Error ? e.message : e}`);
  }
}

/** Шапка урока между строками `---`: простые пары «ключ: значение». */
export function parseLessonMarkdown(source: string, file: string) {
  const { meta, body } = splitFrontMatter(source, file);
  const fm = check(frontmatterSchema, meta, file);
  if (fm.unlocks && !fm.unlockMessage) throw new ContentError(`${file}: при unlocks нужен unlockMessage`);
  if (!body) throw new ContentError(`${file}: пустой текст урока`);
  return { ...fm, body };
}

/** Согласованность квеста-сцен: цены по сценам, порядок вариантов, номера бумаг в действиях. */
function checkScenesQuest(q: ScenesQuest, file: string) {
  const n = q.scenes.length;
  const na = q.assets.length;
  for (const a of q.assets) if (a.prices.length !== n + 1) throw new ContentError(`${file}: у «${a.name}» цен должно быть на одну больше, чем сцен (${n + 1})`);
  if (q.start.shares && q.start.shares.length !== na) throw new ContentError(`${file}: start.shares — по числу бумаг (${na})`);
  if (q.worstScene > n) throw new ContentError(`${file}: worstScene больше числа сцен`);
  const assetOk = (i: number) => Number.isInteger(i) && i >= 0 && i < na;
  for (const [i, sc] of q.scenes.entries()) {
    const ok = sc.order.length === sc.options.length && [...sc.order].sort().every((v, k) => v === k);
    if (!ok) throw new ContentError(`${file}: сцена ${i + 1} — order должен перечислять все варианты по одному разу`);
    for (const o of sc.options) {
      const a = o.action;
      const list = "assets" in a && Array.isArray(a.assets) ? a.assets : a.t === "target" ? [a.asset ?? 0] : [];
      if (!list.every(assetOk)) throw new ContentError(`${file}: сцена ${i + 1} — в действии номер бумаги вне assets`);
      if ((a.t === "split" && a.w.length !== na) || (a.t === "deposit" && a.sell && a.sell.length !== na))
        throw new ContentError(`${file}: сцена ${i + 1} — w / sell по числу бумаг (${na})`);
      if (a.t === "deposit" && !q.deposit) throw new ContentError(`${file}: сцена ${i + 1} — вклад без настройки deposit`);
    }
  }
  for (const p of q.whatIf.prices) if (Array.isArray(p) ? p.length !== na : na !== 1) throw new ContentError(`${file}: whatIf.prices — по цене на каждую бумагу`);
  for (const r of q.whatIf.rows) if (Array.isArray(r.shares) ? r.shares.length !== na : na !== 1 && r.shares !== 0) throw new ContentError(`${file}: whatIf «${r.name}» — shares по числу бумаг`);
}

function uniqueIds(questions: ContentQuestion[], file: string) {
  const seen = new Set<string>();
  for (const q of questions) {
    if (seen.has(q.id)) throw new ContentError(`${file}: id вопроса «${q.id}» повторяется`);
    seen.add(q.id);
  }
}

function loadTest(file: string, label: string) {
  if (!fs.existsSync(file)) throw new ContentError(`нет файла ${label}`);
  const t = check(testSchema, readJson(file), file);
  uniqueIds(t.questions, file);
  const ids = new Set(t.questions.map((q) => q.id));
  for (const h of t.screen?.hints ?? []) {
    for (const q of h.questions) if (!ids.has(q)) throw new ContentError(`${file}: в подсказке «${h.text}» вопрос «${q}», такого нет`);
  }
  return t;
}

/** Номера визуалов из строк `::visual N` текста урока. */
export function visualRefs(body: string) {
  return [...body.matchAll(/^::visual\s+(\d+)\s*$/gm)].map((m) => m[1]);
}

/**
 * Весь курс: блоки по порядку, шаги (уроки с тестами, тесты блока, квесты), финальные тесты.
 * testSize — сколько вопросов в тесте урока (economy.ts: learning.lessonTest.questions).
 */
export function loadCourse(testSize: number, dir = CONTENT_DIR): ContentBlock[] {
  const courseFile = path.join(dir, "course.json");
  const course = check(courseSchema, readJson(courseFile), courseFile);
  const stepSlugs = new Set<string>();
  const blockSlugs = new Set(course.blocks.map((b) => b.slug));

  const blocks = course.blocks.map((b, order) => {
    const steps = b.steps.map((s): ContentStep => {
      if (stepSlugs.has(s.slug)) throw new ContentError(`${courseFile}: шаг «${s.slug}» указан дважды`);
      stepSlugs.add(s.slug);
      const base = { slug: s.slug, kind: s.kind, soon: s.soon, body: "", visuals: {}, questions: [] };
      if (s.soon) return { ...base, title: s.title! };

      if (s.kind === "quest") {
        const file = path.join(dir, "quests", `${s.slug}.json`);
        if (!fs.existsSync(file)) throw new ContentError(`${courseFile}: нет квеста quests/${s.slug}.json`);
        const quest = check(questSchema, readJson(file), file);
        if (quest.type === "scenes") checkScenesQuest(quest, file);
        return { ...base, title: s.title ?? quest.title, quest };
      }

      if (s.kind === "test") {
        const file = path.join(dir, "tests", `${s.slug}.json`);
        const t = loadTest(file, `tests/${s.slug}.json (${courseFile})`);
        if (!s.title) throw new ContentError(`${courseFile}: у теста «${s.slug}» нужно название (title)`);
        return { ...base, title: s.title, questions: t.questions, screen: t.screen };
      }

      const mdFile = path.join(dir, "lessons", `${s.slug}.md`);
      if (!fs.existsSync(mdFile)) throw new ContentError(`${courseFile}: нет файла урока lessons/${s.slug}.md`);
      const lesson = parseLessonMarkdown(fs.readFileSync(mdFile, "utf8"), mdFile);
      const testFile = path.join(dir, "tests", `${s.slug}.json`);
      const t = loadTest(testFile, `tests/${s.slug}.json (${courseFile})`);
      if (t.questions.length !== testSize) {
        throw new ContentError(`${testFile}: в тесте урока должно быть ${testSize} вопросов, сейчас ${t.questions.length}`);
      }
      const visualsFile = path.join(dir, "visuals", `${s.slug}.json`);
      const visuals = fs.existsSync(visualsFile) ? check(visualsSchema, readJson(visualsFile), visualsFile) : {};
      return { ...base, ...lesson, title: s.title ?? lesson.title, questions: t.questions, screen: t.screen, visuals };
    });

    let exam: ContentBlock["exam"] = null;
    if (b.exam) {
      if (b.exam.soon) exam = { title: b.exam.title, soon: true, questions: [] };
      else {
        const file = path.join(dir, "exams", `${b.slug}.json`);
        const t = loadTest(file, `exams/${b.slug}.json (${courseFile}: у блока «${b.slug}» есть exam)`);
        exam = { title: b.exam.title, soon: false, questions: t.questions, screen: t.screen };
      }
    }
    for (const u of b.unlocks) {
      if (u.type === "block" && !blockSlugs.has(u.block)) throw new ContentError(`${courseFile}: блок «${b.slug}» открывает «${u.block}», такого блока нет`);
    }
    if (b.unlocks.length && !b.exam) throw new ContentError(`${courseFile}: открытия у блока «${b.slug}» без финального теста`);
    return { slug: b.slug, title: b.title, subtitle: b.subtitle, order, steps, exam, unlocks: b.unlocks };
  });

  // Ссылки «Что повторить» — только на существующие шаги
  for (const b of blocks) {
    for (const scr of [...b.steps.map((s) => s.screen), b.exam?.screen]) {
      for (const h of scr?.hints ?? []) {
        for (const st of h.steps) if (!stepSlugs.has(st)) throw new ContentError(`${courseFile}: подсказка «${h.text}» ведёт на шаг «${st}», такого нет`);
      }
    }
  }
  return blocks;
}
