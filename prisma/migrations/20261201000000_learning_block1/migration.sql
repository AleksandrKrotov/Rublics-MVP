-- Блок 1 обучения от методиста: шаги разных типов (урок, тест блока, квест), «Скоро», данные шагов.
CREATE TYPE "StepKind" AS ENUM ('LESSON', 'TEST', 'QUEST');

ALTER TABLE "lessons"
  ADD COLUMN "kind" "StepKind" NOT NULL DEFAULT 'LESSON',
  ADD COLUMN "comingSoon" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "meta" JSONB;

ALTER TABLE "learning_blocks" ADD COLUMN "meta" JSONB;

-- Старые уроки-заглушки блока «basics», их тесты и экзамен — удаляем вместе с прогрессом по ним
-- (вопросы, варианты и lesson_progress удаляются каскадом; попытки ссылаются без внешнего ключа).
DELETE FROM "test_attempts"
WHERE "lessonId" IN (SELECT l.id FROM "lessons" l JOIN "learning_blocks" b ON b.id = l."blockId" WHERE b.slug = 'basics')
   OR "blockId" IN (SELECT id FROM "learning_blocks" WHERE slug = 'basics');
DELETE FROM "learning_blocks" WHERE slug = 'basics';

-- Уровней теперь 10 с новыми порогами (economy.ts: levels.thresholds) — пересчитываем по XP.
UPDATE "wallets" SET level = CASE
  WHEN xp >= 3200 THEN 10
  WHEN xp >= 2500 THEN 9
  WHEN xp >= 1900 THEN 8
  WHEN xp >= 1400 THEN 7
  WHEN xp >= 1050 THEN 6
  WHEN xp >= 750 THEN 5
  WHEN xp >= 450 THEN 4
  WHEN xp >= 250 THEN 3
  WHEN xp >= 100 THEN 2
  ELSE 1
END;
