// Скрипт импорта (pnpm content:import) на настоящих документах методиста из education/.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(".");
const EDU = path.join(ROOT, "education");
const CONTENT = path.join(ROOT, "src/content/learning");

function run(src: string, out: string) {
  try {
    return { code: 0, out: execFileSync(path.join(ROOT, "node_modules/.bin/tsx"), ["scripts/import-content.ts", src, out], { cwd: ROOT, encoding: "utf8" }) };
  } catch (e) {
    const err = e as { status: number; stdout: string; stderr: string };
    return { code: err.status, out: `${err.stdout}${err.stderr}` };
  }
}

const tmp = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), name));
const read = (dir: string) =>
  Object.fromEntries(
    (fs.readdirSync(dir, { recursive: true }) as string[])
      .filter((f) => fs.statSync(path.join(dir, f)).isFile())
      .sort()
      .map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]),
  );

describe.skipIf(!fs.existsSync(EDU))("импорт контента от методиста", () => {
  it("даёт то же, что лежит в репозитории, и повторный запуск ничего не меняет (ручные визуалы, квесты, экраны тестов целы)", () => {
    const out = tmp("import-");
    fs.cpSync(CONTENT, out, { recursive: true });
    const first = run(EDU, out);
    expect(first.code, first.out).toBe(0);
    expect(first.out).toMatch(/Импортировано: уроков 6, вопросов 55/);
    expect(first.out).toMatch(/без рисунка в visuals\/: 0/);
    expect(first.out).toMatch(/Проверка курса .*: ок/);
    expect(read(out)).toEqual(read(CONTENT));
    run(EDU, out);
    expect(read(out)).toEqual(read(CONTENT));
    const exam = JSON.parse(fs.readFileSync(path.join(out, "exams/money.json"), "utf8"));
    expect(exam.screen.maxHints).toBe(2);
    expect(exam.questions).toHaveLength(15);
  }, 60_000);

  it("вопрос без отметки ✓ или без разбора — понятная ошибка с файлом и вопросом, ничего не записано", () => {
    const src = tmp("edu-");
    fs.cpSync(EDU, src, { recursive: true });
    const file = fs.readdirSync(src).find((f) => f.normalize("NFC").startsWith("Урок_1_1_"))!;
    const text = fs.readFileSync(path.join(src, file), "utf8");
    fs.writeFileSync(path.join(src, file), text.replace("Все в стране договорились принимать её в оплату ✓", "Все в стране договорились принимать её в оплату").replace("**Разбор:** Цена в рублях", "Цена в рублях"));
    const out = tmp("import-bad-");
    const r = run(src, out);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/вопрос 1 «Почему бумажка.*верный ответ \(✓\) должен быть ровно один, сейчас 0/);
    expect(r.out).toMatch(/вопрос 2 .*нет разбора/);
    expect(fs.readdirSync(out)).toEqual([]);
  }, 60_000);
});
