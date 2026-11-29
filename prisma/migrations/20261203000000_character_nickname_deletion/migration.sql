-- Уникальный ник без учёта регистра: ключ только у выбранных ников (у временных «Игрок_NNNN» — NULL)
ALTER TABLE "profiles" ADD COLUMN "nicknameKey" TEXT;

-- Существующие выбранные ники: ключ получает самый ранний владелец, совпадения у остальных
-- возвращаются к временному нику «Игрок_NNNN» — его можно сразу сменить
WITH ranked AS (
  SELECT p."userId", row_number() OVER (
    PARTITION BY p."nicknameLower" ORDER BY p."nicknameChangedAt" NULLS LAST, p."createdAt", p."userId"
  ) AS rn
  FROM "profiles" p
  WHERE p."nicknameStatus" <> 'TEMP'
)
UPDATE "profiles" p SET "nicknameKey" = p."nicknameLower"
FROM ranked r WHERE r."userId" = p."userId" AND r.rn = 1;

UPDATE "profiles" p SET
  "nickname" = 'Игрок_' || right(u."publicId"::text, 4),
  "nicknameLower" = lower('Игрок_' || right(u."publicId"::text, 4)),
  "nicknameStatus" = 'TEMP',
  "nicknameChangedAt" = NULL
FROM "users" u
WHERE u.id = p."userId" AND p."nicknameStatus" <> 'TEMP' AND p."nicknameKey" IS NULL;

CREATE UNIQUE INDEX "profiles_nicknameKey_key" ON "profiles"("nicknameKey");

-- Удаление аккаунта: worker ищет просроченные запросы
CREATE INDEX "profiles_deletionRequestedAt_idx" ON "profiles"("deletionRequestedAt");
