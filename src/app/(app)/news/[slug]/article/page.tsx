import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Markdown } from "@/components/learning/markdown";
import { BackButton } from "@/components/market/ui";
import { formatDateMsk } from "@/lib/format";
import { listStories } from "@/lib/news/queries";
import { storyScope } from "@/lib/news/scope";
import { requireReadyPlayer } from "@/lib/player";

async function Article({ params, searchParams }: PageProps<"/news/[slug]/article">) {
  const user = await requireReadyPlayer();
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const scope = storyScope(sp.secid);
  const story = (await listStories(user.id, scope.secid)).find((s) => s.slug === slug);
  if (!story?.body) notFound();
  return (
    <article className="flex flex-col gap-4">
      <div className="flex items-center gap-2 pt-2">
        <BackButton href={`/news/${slug}${scope.query}`} />
        <span className="flex h-7 items-center rounded-[14px] bg-violet-soft px-3 text-[13px] font-semibold text-violet">{story.label}</span>
      </div>
      <div className="flex flex-col gap-4 rounded-3xl bg-white p-5">
        <span className="text-sm font-medium text-t2">{formatDateMsk(story.publishedAt)}</span>
        <h1 className="m-0 text-[28px] leading-[1.15] font-bold">{story.title}</h1>
        <p className="m-0 text-[17px] leading-[1.45] font-medium">{story.story}</p>
        <Markdown source={story.body} />
      </div>
    </article>
  );
}

/** Полный текст новости («Читать полностью» в сторис). */
export default function ArticlePage(props: PageProps<"/news/[slug]/article">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-white" />}>
      <Article {...props} />
    </Suspense>
  );
}
