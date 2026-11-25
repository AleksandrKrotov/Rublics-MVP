// Учебный контент из src/content/learning → таблицы LearningBlock / Lesson / Question.
// Идемпотентно: upsert по slug и по id вопросов из контента. Убранное из контента скрывается
// (isActive = false), а не удаляется — прогресс игроков сохраняется.

import type { PrismaClient } from "../../src/generated/prisma/client";
import { learning } from "../../src/config/economy";
import { loadCourse, type ContentQuestion } from "../../src/lib/learning/content";

/** Вопросы одного теста/экзамена: id в БД — «<владелец>:<id из контента>», варианты — «…:<номер>». */
async function syncQuestions(
  db: PrismaClient,
  owner: { kind: "LESSON_TEST"; lessonId: string; prefix: string } | { kind: "EXAM"; blockId: string; prefix: string },
  questions: ContentQuestion[],
) {
  const ids: string[] = [];
  for (const [order, q] of questions.entries()) {
    const id = `${owner.prefix}:${q.id}`;
    ids.push(id);
    const data = {
      kind: owner.kind,
      lessonId: owner.kind === "LESSON_TEST" ? owner.lessonId : null,
      blockId: owner.kind === "EXAM" ? owner.blockId : null,
      text: q.text,
      image: q.image ?? null,
      tag: q.tag === "chart" ? ("CHART" as const) : ("THEORY" as const),
      explanation: q.explanation,
      order,
    };
    await db.question.upsert({ where: { id }, create: { id, ...data }, update: data });
    const optionIds = q.options.map((_, i) => `${id}:${i}`);
    for (const [i, text] of q.options.entries()) {
      const od = { questionId: id, text, isCorrect: i === q.correct, order: i };
      await db.questionOption.upsert({ where: { id: optionIds[i] }, create: { id: optionIds[i], ...od }, update: od });
    }
    await db.questionOption.deleteMany({ where: { questionId: id, id: { notIn: optionIds } } });
  }
  const where = owner.kind === "LESSON_TEST" ? { lessonId: owner.lessonId } : { blockId: owner.blockId, kind: "EXAM" as const };
  await db.question.deleteMany({ where: { ...where, id: { notIn: ids } } });
}

export async function seedLearning(db: PrismaClient) {
  const course = loadCourse(learning.lessonTest.questions);
  const blockSlugs: string[] = [];
  const lessonSlugs: string[] = [];
  let questions = 0;

  for (const b of course) {
    blockSlugs.push(b.slug);
    const bd = { order: b.order, title: b.title, subtitle: b.subtitle ?? null, hasExam: b.exam != null, isActive: true };
    const block = await db.learningBlock.upsert({ where: { slug: b.slug }, create: { slug: b.slug, ...bd }, update: bd });

    for (const [order, l] of b.lessons.entries()) {
      lessonSlugs.push(l.slug);
      const ld = {
        blockId: block.id,
        order,
        title: l.title,
        body: l.body,
        minutes: l.minutes ?? null,
        isActive: true,
        unlocksAssetClass: l.unlocks ?? null,
        unlockMessage: l.unlockMessage ?? null,
      };
      const lesson = await db.lesson.upsert({ where: { slug: l.slug }, create: { slug: l.slug, ...ld }, update: ld });
      await syncQuestions(db, { kind: "LESSON_TEST", lessonId: lesson.id, prefix: l.slug }, l.questions);
      questions += l.questions.length;
    }
    await syncQuestions(db, { kind: "EXAM", blockId: block.id, prefix: `exam-${b.slug}` }, b.exam ?? []);
    questions += b.exam?.length ?? 0;
  }

  await db.lesson.updateMany({ where: { slug: { notIn: lessonSlugs } }, data: { isActive: false } });
  await db.learningBlock.updateMany({ where: { slug: { notIn: blockSlugs } }, data: { isActive: false } });
  return { blocks: course.length, lessons: lessonSlugs.length, questions };
}
