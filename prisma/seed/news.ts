// Новости-сторис из src/content/news → NewsArticle / NewsInstrument. Идемпотентно: upsert по slug,
// связи с бумагами пересобираются. Убранная из папки новость скрывается (isActive = false),
// отметки о просмотре остаются.

import type { PrismaClient } from "../../src/generated/prisma/client";
import { loadNews } from "../../src/lib/news/content";

export async function seedNews(db: PrismaClient) {
  const instruments = await db.instrument.findMany({ select: { id: true, secid: true } });
  const bySecid = new Map(instruments.map((i) => [i.secid, i.id]));
  const news = loadNews(undefined, new Set(bySecid.keys()));

  for (const n of news) {
    const data = {
      title: n.title,
      summary: n.story,
      body: n.body,
      label: n.label,
      color: n.color,
      publishedAt: new Date(`${n.date}T00:00:00+03:00`),
      isActive: true,
    };
    const row = await db.newsArticle.upsert({ where: { slug: n.slug }, create: { slug: n.slug, ...data }, update: data, select: { id: true } });
    await db.newsInstrument.deleteMany({ where: { newsId: row.id } });
    if (n.instruments.length) {
      await db.newsInstrument.createMany({ data: n.instruments.map((s) => ({ newsId: row.id, instrumentId: bySecid.get(s)! })) });
    }
  }
  await db.newsArticle.updateMany({ where: { slug: { notIn: news.map((n) => n.slug) } }, data: { isActive: false } });
  return news.length;
}
