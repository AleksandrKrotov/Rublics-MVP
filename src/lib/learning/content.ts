// Загрузка и проверка учебного контента из src/content/learning (markdown + JSON).
// Используется seed'ом (контент → БД) и юнит-тестом. Ошибки — понятным текстом с именем файла.
// Формат описан в src/content/learning/README.md.

import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { check, ContentError, splitFrontMatter } from "../content/frontmatter"; // относительный путь: файл грузит и seed

export const CONTENT_DIR = path.resolve(process.cwd(), "src/content/learning");

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug: латиница, цифры и дефис");
const assetClass = z.enum(["BOND", "FUTURE", "CURRENCY"]);

const courseSchema = z.object({
  blocks: z
    .array(
      z.object({
        slug,
        title: z.string().min(1).max(80),
        subtitle: z.string().max(160).optional(),
        /** Есть ли экзамен в конце блока (файл exams/<slug>.json). */
        exam: z.boolean(),
        lessons: z.array(slug).min(1),
      }),
    )
    .min(1),
});

const frontmatterSchema = z.object({
  title: z.string().min(1).max(100),
  minutes: z.coerce.number().int().min(1).max(60).optional(),
  unlocks: assetClass.optional(),
  unlockMessage: z.string().min(1).max(300).optional(),
});

const questionSchema = z
  .object({
    id: slug,
    text: z.string().min(1).max(500),
    tag: z.enum(["theory", "chart"]).default("theory"),
    image: z.string().regex(/^\/learning\/[\w./-]+$/, "картинка — путь от /learning/").optional(),
    options: z.array(z.string().min(1).max(200)).min(3).max(4),
    /** Номер верного варианта, с 0. */
    correct: z.number().int().min(0),
    explanation: z.string().min(1).max(600),
  })
  .refine((q) => q.correct < q.options.length, { message: "correct — номер варианта (с 0), такого варианта нет" });

const testSchema = z.object({ questions: z.array(questionSchema).min(1) });

export type ContentQuestion = z.infer<typeof questionSchema>;
export type ContentLesson = z.infer<typeof frontmatterSchema> & {
  slug: string;
  body: string;
  questions: ContentQuestion[];
};
export type ContentBlock = {
  slug: string;
  title: string;
  subtitle?: string;
  order: number;
  lessons: ContentLesson[];
  exam: ContentQuestion[] | null;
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

function uniqueIds(questions: ContentQuestion[], file: string) {
  const seen = new Set<string>();
  for (const q of questions) {
    if (seen.has(q.id)) throw new ContentError(`${file}: id вопроса «${q.id}» повторяется`);
    seen.add(q.id);
  }
}

/**
 * Весь курс: блоки по порядку, уроки с тестами, экзамены.
 * testSize — сколько вопросов в тесте урока (economy.ts: learning.lessonTest.questions).
 */
export function loadCourse(testSize: number, dir = CONTENT_DIR): ContentBlock[] {
  const courseFile = path.join(dir, "course.json");
  const course = check(courseSchema, readJson(courseFile), courseFile);
  const lessonSlugs = new Set<string>();
  return course.blocks.map((b, order) => {
    const lessons = b.lessons.map((ls) => {
      if (lessonSlugs.has(ls)) throw new ContentError(`${courseFile}: урок «${ls}» указан дважды`);
      lessonSlugs.add(ls);
      const mdFile = path.join(dir, "lessons", `${ls}.md`);
      if (!fs.existsSync(mdFile)) throw new ContentError(`${courseFile}: нет файла урока lessons/${ls}.md`);
      const lesson = parseLessonMarkdown(fs.readFileSync(mdFile, "utf8"), mdFile);
      const testFile = path.join(dir, "tests", `${ls}.json`);
      if (!fs.existsSync(testFile)) throw new ContentError(`${courseFile}: нет теста tests/${ls}.json`);
      const { questions } = check(testSchema, readJson(testFile), testFile);
      if (questions.length !== testSize) {
        throw new ContentError(`${testFile}: в тесте урока должно быть ${testSize} вопросов, сейчас ${questions.length}`);
      }
      uniqueIds(questions, testFile);
      return { slug: ls, ...lesson, questions };
    });
    let exam: ContentQuestion[] | null = null;
    if (b.exam) {
      const examFile = path.join(dir, "exams", `${b.slug}.json`);
      if (!fs.existsSync(examFile)) throw new ContentError(`${courseFile}: у блока «${b.slug}» exam: true, но нет exams/${b.slug}.json`);
      exam = check(testSchema, readJson(examFile), examFile).questions;
      uniqueIds(exam, examFile);
    }
    return { slug: b.slug, title: b.title, subtitle: b.subtitle, order, lessons, exam };
  });
}
