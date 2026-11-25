// Загрузка и проверка новостей-сторис из src/content/news/*.md. Используется seed'ом (файлы → БД)
// и юнит-тестом. Формат — src/content/news/README.md. Ошибки — с именем файла.

import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { check, ContentError, splitFrontMatter } from "../content/frontmatter"; // относительный путь: файл грузит и seed

export const NEWS_DIR = path.resolve(process.cwd(), "src/content/news");

/** Фон сторис — цвета макета «7.1 · Новость — сторис». */
export const STORY_COLORS = { violet: "#522c80", black: "#000000" } as const;
export type StoryColor = keyof typeof STORY_COLORS;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const metaSchema = z.object({
  title: z.string().min(1).max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "дата — ГГГГ-ММ-ДД"),
  label: z.string().min(1).max(30).default("Эксперт объясняет"),
  color: z.enum(["violet", "black"]).default("violet"),
  story: z.string().min(1).max(320),
  instruments: z
    .string()
    .default("")
    .transform((s) => s.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean))
    .pipe(z.array(z.string().regex(/^[A-Z0-9-]{1,20}$/, "код бумаги — как на бирже, например SBER"))),
});

export type ContentNews = z.infer<typeof metaSchema> & { slug: string; body: string | null };

export function parseNewsMarkdown(source: string, file: string): Omit<ContentNews, "slug"> {
  const { meta, body } = splitFrontMatter(source, file);
  const m = check(metaSchema, meta, file);
  if (Number.isNaN(new Date(`${m.date}T00:00:00+03:00`).getTime())) throw new ContentError(`${file}: дата «${m.date}» не существует`);
  return { ...m, body: body || null };
}

/** Все новости папки, свежие первыми. knownSecids — коды бумаг из БД/seed: связь с неизвестной бумагой — ошибка. */
export function loadNews(dir = NEWS_DIR, knownSecids?: Set<string>): ContentNews[] {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "README.md");
  const news = files.map((f) => {
    const slug = f.slice(0, -3);
    const file = path.join(dir, f);
    if (!SLUG.test(slug)) throw new ContentError(`${file}: имя файла — латиница, цифры и дефис (это код новости)`);
    const n = parseNewsMarkdown(fs.readFileSync(file, "utf8"), file);
    for (const s of n.instruments) {
      if (knownSecids && !knownSecids.has(s)) throw new ContentError(`${file}: бумаги «${s}» нет в списке инструментов`);
    }
    return { slug, ...n };
  });
  return news.sort((a, b) => (a.date === b.date ? a.slug.localeCompare(b.slug) : a.date < b.date ? 1 : -1));
}

export { ContentError };
