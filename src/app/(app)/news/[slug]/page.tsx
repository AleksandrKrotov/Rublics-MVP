import { Suspense } from "react";
import { notFound } from "next/navigation";
import { StoryViewer } from "@/components/news/story-viewer";
import { formatDateMsk } from "@/lib/format";
import { listStories } from "@/lib/news/queries";
import { storyScope } from "@/lib/news/scope";
import { requireReadyPlayer } from "@/lib/player";

async function Story({ params, searchParams }: PageProps<"/news/[slug]">) {
  const user = await requireReadyPlayer();
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const scope = storyScope(sp.secid);
  const stories = await listStories(user.id, scope.secid);
  const start = stories.findIndex((s) => s.slug === slug);
  if (start < 0) notFound();
  return (
    <StoryViewer
      key={slug}
      stories={stories.map((s) => ({
        slug: s.slug,
        title: s.title,
        story: s.story,
        label: s.label,
        bg: s.bg,
        date: formatDateMsk(s.publishedAt),
        hasArticle: Boolean(s.body),
      }))}
      startIndex={start}
      closeHref={scope.closeHref}
      query={scope.query}
    />
  );
}

/** Сторис-новости на весь экран (макет «7.1 · Новость — сторис»). */
export default function StoryPage(props: PageProps<"/news/[slug]">) {
  return (
    <Suspense fallback={<div className="fixed inset-0 z-50 bg-violet" />}>
      <Story {...props} />
    </Suspense>
  );
}
