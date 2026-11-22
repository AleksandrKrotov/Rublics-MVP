-- AlterTable
ALTER TABLE "quotes" ADD COLUMN     "priceAt" TIMESTAMP(3),
ADD COLUMN     "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "clientOrderId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "orders_portfolioId_clientOrderId_key" ON "orders"("portfolioId", "clientOrderId");

