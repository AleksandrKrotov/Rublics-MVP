-- Гардероб: каталог предметов — в контенте (src/content/wardrobe.ts), в БД — код предмета.
-- Таблицы user_items и savings_goals раньше не использовались (заготовка) — очищаем перед сменой ключей.
DELETE FROM "user_items";
DELETE FROM "savings_goals";
-- Жильё: housingStage у существующих игроков остаётся NULL — при первом расчёте ставится по уровню без окна переезда.

-- DropForeignKey
ALTER TABLE "savings_goals" DROP CONSTRAINT "savings_goals_itemId_fkey";

-- DropForeignKey
ALTER TABLE "user_items" DROP CONSTRAINT "user_items_itemId_fkey";

-- AlterTable
ALTER TABLE "profiles" ADD COLUMN     "housingDisplaced" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "housingMovedFrom" INTEGER,
ADD COLUMN     "housingStage" INTEGER;

-- AlterTable
ALTER TABLE "savings_goals" DROP COLUMN "itemId",
ADD COLUMN     "itemCode" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "user_items" DROP CONSTRAINT "user_items_pkey",
DROP COLUMN "itemId",
ADD COLUMN     "id" TEXT NOT NULL,
ADD COLUMN     "itemCode" TEXT NOT NULL,
ADD COLUMN     "pricePaid" INTEGER NOT NULL DEFAULT 0,
ADD CONSTRAINT "user_items_pkey" PRIMARY KEY ("id");

-- CreateIndex
CREATE UNIQUE INDEX "user_items_userId_itemCode_key" ON "user_items"("userId", "itemCode");

