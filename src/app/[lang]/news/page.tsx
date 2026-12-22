import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { listPublicNews } from "@/lib/leads/public";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { pageMeta } from "@/lib/site";
import { NewsList } from "@/components/NewsList";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";

export async function generateMetadata({ params }: PageProps<"/[lang]/news">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return pageMeta(lang, "/news", dict.news.title, dict.news.subtitle);
}

export default async function NewsPage({ params }: PageProps<"/[lang]/news">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.news.title} subtitle={dict.news.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <News lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function News({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await connection();
  const items = await listPublicNews();
  return items.length === 0 ? <EmptyState>{dict.news.empty}</EmptyState> : <NewsList items={items} lang={lang} dict={dict} />;
}
