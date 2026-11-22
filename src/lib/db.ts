import "server-only";
import { createPrismaClient, type Db } from "@/lib/db-client";

const globalForPrisma = globalThis as unknown as { prisma?: Db };

/** Один клиент на процесс; в dev переживает hot reload. */
export const db = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
