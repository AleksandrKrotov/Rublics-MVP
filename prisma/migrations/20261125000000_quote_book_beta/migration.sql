-- Мини-стакан и торги за день (marketdata ISS) + бета к индексу МосБиржи
ALTER TABLE "quotes" ADD COLUMN "bid" DECIMAL(20,6),
ADD COLUMN "offer" DECIMAL(20,6),
ADD COLUMN "bidDepthLots" BIGINT,
ADD COLUMN "offerDepthLots" BIGINT,
ADD COLUMN "valueToday" DECIMAL(24,2),
ADD COLUMN "capitalization" DECIMAL(24,2);

ALTER TABLE "instruments" ADD COLUMN "beta" DECIMAL(9,4),
ADD COLUMN "betaAt" TIMESTAMP(3);
