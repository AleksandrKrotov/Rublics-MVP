-- Движок обучения: контент из файлов, попытки тестов с проверкой на сервере
ALTER TABLE "learning_blocks" ADD COLUMN "subtitle" TEXT,
ADD COLUMN "hasExam" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "lessons" ADD COLUMN "minutes" INTEGER,
ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "test_attempts" ALTER COLUMN "answers" SET DEFAULT '[]',
ADD COLUMN "xpAwarded" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "finishedAt" TIMESTAMP(3),
ADD COLUMN "result" JSONB;

CREATE INDEX "test_attempts_userId_lessonId_idx" ON "test_attempts"("userId", "lessonId");
CREATE INDEX "test_attempts_userId_blockId_idx" ON "test_attempts"("userId", "blockId");
