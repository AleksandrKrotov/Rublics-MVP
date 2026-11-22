import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Создание Prisma-клиента без `server-only`: нужно фоновому worker
 * (обычный Node без React). В коде приложения импортируйте `db` из `@/lib/db`.
 */
export function createPrismaClient() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter });
}

export type Db = ReturnType<typeof createPrismaClient>;
