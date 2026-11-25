// Общее для контент-файлов (уроки, новости): ошибка с именем файла, проверка zod, шапка markdown.

import type { z } from "zod";

export class ContentError extends Error {}

export function check<T>(schema: z.ZodType<T>, value: unknown, file: string): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    const issues = r.error.issues.map((i) => `  ${i.path.join(".") || "(корень)"}: ${i.message}`).join("\n");
    throw new ContentError(`${file}:\n${issues}`);
  }
  return r.data;
}

/** Шапка между строками `---` (простые пары «ключ: значение») и текст после неё. */
export function splitFrontMatter(source: string, file: string) {
  const m = source.replace(/^﻿/, "").match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new ContentError(`${file}: в начале нужна шапка между строками ---`);
  const meta: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const kv = line.match(/^([A-Za-z]+):\s*(.*)$/);
    if (!kv) throw new ContentError(`${file}: строка шапки «${line}» — нужно «ключ: значение»`);
    meta[kv[1]] = kv[2].trim().replace(/^"(.*)"$/, "$1");
  }
  return { meta, body: m[2].trim() };
}
