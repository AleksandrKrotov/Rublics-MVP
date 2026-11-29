-- Вступительный опрос: стиль игрока и время прохождения
CREATE TYPE "SurveyStyle" AS ENUM ('STRATEGIST', 'EXPLORER', 'EXPERIMENTER');

ALTER TABLE "profiles" ADD COLUMN "surveyStyle" "SurveyStyle",
ADD COLUMN "surveyDoneAt" TIMESTAMP(3);
