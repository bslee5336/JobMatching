import Link from "next/link";
import { connection } from "next/server";
import { latestPublicOpportunities } from "@/lib/opportunities";
import { listPublicNews } from "@/lib/leads/public";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { NewsList } from "./NewsList";
import { OpportunityCard } from "./OpportunityCards";
import { Icon } from "./ui";

/** 홈: 새로 올라온 공고·과정과 소식. 아직 없으면 자리를 비우지 않고 통째로 숨긴다 */
export async function HomeLatest({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await connection();
  const [opps, news] = await Promise.all([latestPublicOpportunities(6), listPublicNews(4)]);
  if (opps.length === 0 && news.length === 0) return null;
  const t = dict.news;
  return (
    <section className="mx-auto max-w-6xl space-y-14 px-4 pt-20 sm:px-6">
      {opps.length > 0 && (
        <div>
          <Head title={t.latest} href={`/${lang}/opportunities`} more={t.more} />
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {opps.map((o) => (
              <OpportunityCard key={o.data.id} opp={o} dict={dict} lang={lang} />
            ))}
          </div>
        </div>
      )}
      {news.length > 0 && (
        <div>
          <Head title={t.title} href={`/${lang}/news`} more={t.more} />
          <div className="mt-6">
            <NewsList items={news} lang={lang} dict={dict} />
          </div>
        </div>
      )}
    </section>
  );
}

function Head({ title, href, more }: { title: string; href: string; more: string }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
      <Link href={href} className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
        {more}
        <Icon name="arrow" className="size-4" />
      </Link>
    </div>
  );
}
