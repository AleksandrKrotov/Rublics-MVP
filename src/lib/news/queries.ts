// Новости-сторис для игрока: список (все или по бумаге) с отметкой «просмотрено» и сама отметка.

import "server-only";
import { ApiError } from "@/lib/api-error";
import { db } from "@/lib/db";
import { STORY_COLORS, type StoryColor } from "@/lib/news/content";

export type Story = {
  slug: string;
  title: string;
  story: string;
  body: string | null;
  label: string;
  bg: string;
  publishedAt: Date;
  viewed: boolean;
};

/** Активные новости, свежие первыми. secid — только связанные с этой бумагой. */
export async function listStories(userId: string, secid?: string): Promise<Story[]> {
  const rows = await db.newsArticle.findMany({
    where: { isActive: true, ...(secid && { instruments: { some: { instrument: { secid } } } }) },
    orderBy: [{ publishedAt: "desc" }, { slug: "asc" }],
    select: {
      slug: true,
      title: true,
      summary: true,
      body: true,
      label: true,
      color: true,
      publishedAt: true,
      views: { where: { userId }, select: { viewedAt: true } },
    },
  });
  return rows.map((r) => ({
    slug: r.slug,
    title: r.title,
    story: r.summary,
    body: r.body,
    label: r.label ?? "Эксперт объясняет",
    bg: STORY_COLORS[(r.color as StoryColor) ?? "violet"] ?? STORY_COLORS.violet,
    publishedAt: r.publishedAt,
    viewed: r.views.length > 0,
  }));
}

/** Игрок посмотрел сторис. Повтор и параллельные запросы — одна запись (первичный ключ userId+newsId). */
export async function markStoryViewed(userId: string, slug: string) {
  const news = await db.newsArticle.findFirst({ where: { slug, isActive: true }, select: { id: true } });
  if (!news) throw new ApiError("NOT_FOUND", "Новость не найдена.", 404);
  await db.$executeRaw`
    INSERT INTO news_views ("userId", "newsId", "viewedAt") VALUES (${userId}, ${news.id}, now())
    ON CONFLICT DO NOTHING`;
  return { viewed: true };
}
