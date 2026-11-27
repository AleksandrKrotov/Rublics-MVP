// Учебный контент из src/content/learning → таблицы LearningBlock / Lesson / Question.
// Каждый шаг дорожки (урок, тест блока, квест, шаг «Скоро») — строка Lesson с kind; финальный тест — экзамен блока.
// Идемпотентно: upsert по slug и по id вопросов из контента. Убранное из контента скрывается
// (isActive = false), а не удаляется — прогресс игроков сохраняется.

import type { PrismaClient } from "../../src/generated/prisma/client";
import { learning } from "../../src/config/economy";
import { loadCourse, type ContentQuestion } from "../../src/lib/learning/content";

const KIND = { lesson: "LESSON", test: "TEST", quest: "QUEST" } as const;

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
  const stepSlugs: string[] = [];
  let questions = 0;

  for (const b of course) {
    blockSlugs.push(b.slug);
    const meta = {
      unlocks: b.unlocks,
      examTitle: b.exam?.title ?? null,
      examSoon: b.exam?.soon ?? false,
      screen: b.exam?.screen ?? null,
    };
    const bd = { order: b.order, title: b.title, subtitle: b.subtitle ?? null, hasExam: b.exam != null, isActive: true, meta };
    const block = await db.learningBlock.upsert({ where: { slug: b.slug }, create: { slug: b.slug, ...bd }, update: bd });

    for (const [order, s] of b.steps.entries()) {
      stepSlugs.push(s.slug);
      const sm = {
        visuals: s.visuals,
        bridge: s.bridge ?? null,
        screen: s.screen ?? null,
        quest: s.quest ?? null,
      };
      const ld = {
        blockId: block.id,
        order,
        title: s.title,
        body: s.body,
        minutes: s.minutes ?? null,
        isActive: true,
        kind: KIND[s.kind],
        comingSoon: s.soon,
        meta: sm,
        unlocksAssetClass: s.unlocks ?? null,
        unlockMessage: s.unlockMessage ?? null,
      };
      const lesson = await db.lesson.upsert({ where: { slug: s.slug }, create: { slug: s.slug, ...ld }, update: ld });
      await syncQuestions(db, { kind: "LESSON_TEST", lessonId: lesson.id, prefix: s.slug }, s.questions);
      questions += s.questions.length;
    }
    await syncQuestions(db, { kind: "EXAM", blockId: block.id, prefix: `exam-${b.slug}` }, b.exam?.questions ?? []);
    questions += b.exam?.questions.length ?? 0;
  }

  await db.lesson.updateMany({ where: { slug: { notIn: stepSlugs } }, data: { isActive: false } });
  await db.learningBlock.updateMany({ where: { slug: { notIn: blockSlugs } }, data: { isActive: false } });
  return { blocks: course.length, lessons: stepSlugs.length, questions };
}
