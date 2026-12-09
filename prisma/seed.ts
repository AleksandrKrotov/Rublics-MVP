import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { companySectorName } from "../src/content/companies";
import { achievements } from "./seed/achievements";
import { bonds, instruments } from "./seed/instruments";
import { seedLearning } from "./seed/learning";
import { syncLevels } from "./seed/levels";
import { seedNews } from "./seed/news";
import { backfillAchievementXp, checkAllPlayers, COURSE_LESSONS_WHERE } from "../src/lib/achievements/service";
import { isDemoMode } from "../src/lib/demo/guard";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  // Идемпотентно: upsert по уникальному коду, можно запускать повторно.
  for (const [order, a] of achievements.entries()) {
    const data = { ...a, target: a.target ?? null, enabled: a.enabled ?? true, hidden: a.hidden ?? false, order };
    await db.achievement.upsert({ where: { code: a.code }, create: data, update: data });
  }

  for (const i of instruments) {
    const sector = companySectorName(i.secid);
    if (!sector) throw new Error(`seed: у акции ${i.secid} нет карточки с сектором в src/content/companies`);
    const data = { ...i, sector, type: "STOCK" as const, isActive: true };
    await db.instrument.upsert({ where: { secid: i.secid }, create: data, update: data });
  }
  // Акции, убранные из списка: удаляем вместе с котировками и свечами; если по бумаге уже были
  // сделки, заявки или позиции (их удалить нельзя) — скрываем (isActive = false).
  const removed = await db.instrument.findMany({
    where: { type: "STOCK", secid: { notIn: instruments.map((i) => i.secid) } },
    select: { id: true, _count: { select: { positions: true, orders: true, trades: true } } },
  });
  for (const r of removed) {
    const { positions, orders, trades } = r._count;
    if (positions + orders + trades === 0) await db.instrument.delete({ where: { id: r.id } });
    else await db.instrument.update({ where: { id: r.id }, data: { isActive: false } });
  }
  for (const b of bonds) {
    const data = { ...b, type: "BOND" as const };
    await db.instrument.upsert({ where: { secid: b.secid }, create: data, update: data });
  }

  const learning = await seedLearning(db);
  const news = await seedNews(db);
  // «Книжный червь» — все уроки курса: прогресс «N из всех уроков»
  await db.achievement.update({ where: { code: "bookworm" }, data: { target: await db.lesson.count({ where: COURSE_LESSONS_WHERE }) } });
  const relevelled = await syncLevels(db);
  // Достижения существующим игрокам — по уже сделанному, без тостов (повтор ничего не выдаёт)
  const awarded = await checkAllPlayers(db, { notify: false });
  // XP за достижения, полученные раньше (временно для кейс-чемпионата): один раз, уровень пересчитывается
  // Демо-стенд: демо-игроки получают достижения без XP (src/lib/demo/seed-player.ts) — не доначисляем
  const backfilledXp = isDemoMode() ? 0 : await backfillAchievementXp(db);

  console.log(
    `seed: ${achievements.length} достижений, ${instruments.length} акций, ${bonds.length} облигаций, ` +
      `обучение: ${learning.blocks} блок(ов), ${learning.lessons} урок(ов), ${learning.questions} вопрос(ов), новости: ${news}, ` +
      `уровень пересчитан у ${relevelled} игрок(ов), выдано достижений: ${awarded}, доначислено XP за достижения: ${backfilledXp}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
