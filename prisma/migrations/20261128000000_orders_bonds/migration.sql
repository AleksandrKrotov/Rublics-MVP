-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LedgerSource" ADD VALUE 'ORDER_RESERVE';
ALTER TYPE "LedgerSource" ADD VALUE 'ORDER_RELEASE';

-- AlterEnum
ALTER TYPE "PayoutType" ADD VALUE 'AMORTIZATION';

-- AlterEnum
ALTER TYPE "OrderType" ADD VALUE 'STOP_BUY';

-- AlterTable
ALTER TABLE "instrument_payouts" ADD COLUMN     "paidAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "portfolios" ADD COLUMN     "reserved" DECIMAL(20,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "positions" ADD COLUMN     "reservedQty" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "reservedCash" DECIMAL(20,2) NOT NULL DEFAULT 0,
ADD COLUMN     "reservedQty" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "trades" ADD COLUMN     "accruedInterest" DECIMAL(20,2) NOT NULL DEFAULT 0,
ADD COLUMN     "note" TEXT;

-- CreateIndex
CREATE INDEX "instrument_payouts_paidAt_payDate_idx" ON "instrument_payouts"("paidAt", "payDate");


-- Резервы не уходят в минус, в заявках не больше бумаг, чем в позиции (последний рубеж поверх проверок в коде)
ALTER TABLE "positions" ADD CONSTRAINT "positions_reserved_qty_check" CHECK ("reservedQty" >= 0 AND "reservedQty" <= "quantity");
ALTER TABLE "portfolios" ADD CONSTRAINT "portfolios_reserved_check" CHECK ("reserved" >= 0);
ALTER TABLE "orders" ADD CONSTRAINT "orders_reserved_check" CHECK ("reservedCash" >= 0 AND "reservedQty" >= 0);
