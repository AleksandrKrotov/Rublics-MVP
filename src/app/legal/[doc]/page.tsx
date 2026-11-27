import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LEGAL_DOC_IDS, LEGAL_DOCS, LEGAL_DRAFT_TEXT, legalDocBySlug } from "@/content/legal";

export function generateStaticParams() {
  return LEGAL_DOC_IDS.map((id) => ({ doc: LEGAL_DOCS[id].slug }));
}

export async function generateMetadata({ params }: PageProps<"/legal/[doc]">): Promise<Metadata> {
  const id = legalDocBySlug((await params).doc);
  return { title: id ? `${LEGAL_DOCS[id].title} — Рубликс` : "Рубликс" };
}

/** Юридические документы: открываются без входа (со страницы входа). Тексты пока готовятся. */
export default async function LegalPage({ params }: PageProps<"/legal/[doc]">) {
  const id = legalDocBySlug((await params).doc);
  if (!id) notFound();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 bg-page px-4 py-6">
      <Link href="/login" className="self-start text-[15px] font-semibold underline underline-offset-[3px]">
        Ко входу
      </Link>
      <h1 className="m-0 text-[28px] leading-[1.15] font-bold">{LEGAL_DOCS[id].title}</h1>
      <p className="m-0 rounded-[20px] bg-white p-4 text-base leading-[1.45] text-t2">{LEGAL_DRAFT_TEXT}</p>
    </main>
  );
}
