import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GUIDES, GUIDE_WHO, isGuideWho } from "@/content/guides";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { pageMeta } from "@/lib/site";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui";

// 역할별 사용 설명서. 글은 src/content/guides.ts — 화면을 바꾸면 함께 고친다
export const generateStaticParams = () => GUIDE_WHO.map((who) => ({ who }));

export async function generateMetadata({ params }: PageProps<"/[lang]/guide/[who]">): Promise<Metadata> {
  const { lang, who } = await params;
  if (!isLocale(lang) || !isGuideWho(who)) return {};
  const dict = await getDictionary(lang);
  return pageMeta(lang, `/guide/${who}`, fill(dict.feedback.guideFor, { who: dict.feedback.who[who] }), GUIDES[lang][who].intro);
}

export default async function GuidePage({ params }: PageProps<"/[lang]/guide/[who]">) {
  const { lang, who } = await params;
  if (!isLocale(lang) || !isGuideWho(who)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.feedback;
  const g = GUIDES[lang][who];
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader title={fill(t.guideFor, { who: t.who[who] })} subtitle={g.intro} />
      <nav className="mb-8 flex flex-wrap gap-2 text-sm print:hidden">
        {GUIDE_WHO.map((w) => (
          <Link key={w} href={`/${lang}/guide/${w}`} aria-current={w === who ? "page" : undefined} className={`rounded-full px-4 py-1.5 ${w === who ? "bg-slate-900 text-white" : "border bg-white text-slate-600"}`}>
            {t.who[w]}
          </Link>
        ))}
      </nav>
      <ol className="space-y-8">
        {g.steps.map((s, i) => (
          <li key={s.title} className="flex gap-4">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-bold text-white">{i + 1}</span>
            <div className="min-w-0">
              <h2 className="pt-1 font-semibold">{s.title}</h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700">
                {s.lines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              {s.path && (
                <Link href={`/${lang}${s.path}`} className="mt-2 inline-block text-sm font-medium text-brand-700 hover:underline print:hidden">
                  {t.openPage} →
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>
      <Card className="mt-10 p-6">
        <h2 className="font-semibold">{t.faq}</h2>
        <dl className="mt-4 space-y-4 text-sm">
          {g.faq.map((f) => (
            <div key={f.q}>
              <dt className="font-medium">{f.q}</dt>
              <dd className="mt-1 leading-relaxed text-slate-600">{f.a}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
