-- Новости-сторис: slug из контент-файлов, плашка, цвет, скрытие убранных; полный текст необязателен
-- AlterTable
ALTER TABLE "news_articles" ADD COLUMN     "color" TEXT,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "label" TEXT,
ADD COLUMN     "slug" TEXT NOT NULL,
ALTER COLUMN "body" DROP NOT NULL;

-- CreateTable
CREATE TABLE "news_views" (
    "userId" TEXT NOT NULL,
    "newsId" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "news_views_pkey" PRIMARY KEY ("userId","newsId")
);

-- CreateIndex
CREATE UNIQUE INDEX "news_articles_slug_key" ON "news_articles"("slug");

-- AddForeignKey
ALTER TABLE "news_views" ADD CONSTRAINT "news_views_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "news_views" ADD CONSTRAINT "news_views_newsId_fkey" FOREIGN KEY ("newsId") REFERENCES "news_articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
