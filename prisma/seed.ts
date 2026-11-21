import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { achievements } from "./seed/achievements";
import { instruments } from "./seed/instruments";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  // Идемпотентно: upsert по уникальному коду, можно запускать повторно.
  for (const [order, a] of achievements.entries()) {
    const data = { ...a, target: a.target ?? null, order };
    await db.achievement.upsert({ where: { code: a.code }, create: data, update: data });
  }

  for (const i of instruments) {
    const data = { ...i, type: "STOCK" as const };
    await db.instrument.upsert({ where: { secid: i.secid }, create: data, update: data });
  }

  console.log(`seed: ${achievements.length} достижений, ${instruments.length} инструментов`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
