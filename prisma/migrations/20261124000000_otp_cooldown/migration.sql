-- CreateTable
CREATE TABLE "otp_cooldowns" (
    "key" TEXT NOT NULL,
    "lastSentAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "otp_cooldowns_pkey" PRIMARY KEY ("key")
);

