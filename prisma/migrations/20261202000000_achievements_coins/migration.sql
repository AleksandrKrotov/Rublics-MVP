-- Достижения: выключенные (функция ещё не готова) и скрытые («???» до получения)
ALTER TABLE "achievements" ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "achievements" ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false;

-- Поиск неполученных достижений и доли игроков
CREATE INDEX "user_achievements_achievementId_unlockedAt_idx" ON "user_achievements"("achievementId", "unlockedAt");
