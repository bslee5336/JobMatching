import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PLAN_LIMITS } from "@/lib/domain/billing";
import { ORG_PAGES, orgPageOf } from "@/lib/domain/orgPages";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { pageMeta } from "@/lib/site";
import { InquiryForm } from "@/components/InquiryForm";
import { Card, Icon, btn } from "@/components/ui";

// 기관별 소개와 도입 문의: /for/company, /for/agency, /for/university
export const generateStaticParams = () => ORG_PAGES.map(({ slug }) => ({ type: slug }));

export async function generateMetadata({ params }: PageProps<"/[lang]/for/[type]">): Promise<Metadata> {
  const { lang, type } = await params;
  const p = orgPageOf(type);
  if (!isLocale(lang) || !p) return {};
  const t = (await getDictionary(lang)).recruit.pages[p.key];
  return pageMeta(lang, `/for/${type}`, t.title, t.lead);
}

export default async function ForOrgPage({ params }: PageProps<"/[lang]/for/[type]">) {
  const { lang, type } = await params;
  const p = orgPageOf(type);
  if (!isLocale(lang) || !p) notFound();
  const dict = await getDictionary(lang);
  const t = dict.recruit;
  const x = t.pages[p.key];
  return (
    <>
      <section className="bg-brand-950 text-white">
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:py-20">
          <p className="text-sm font-semibold text-brand-200">{dict.roles[p.key].label}</p>
          <h1 className="mt-3 max-w-3xl text-3xl leading-tight font-bold tracking-tight sm:text-4xl">{x.title}</h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-brand-100">{x.lead}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={`/${lang}/signup`} className={`${btn.base} ${btn.light} ${btn.lg}`}>
              {t.start}
            </Link>
            <a href="#inquiry" className={`${btn.base} ${btn.lg} border border-white/25 text-white hover:bg-white/10`}>
              {t.ask}
            </a>
          </div>
          <p className="mt-5 text-sm text-brand-200">{fill(t.free, { n: PLAN_LIMITS.FREE.openOpportunities })}</p>
        </div>
      </section>
      <div className="mx-auto max-w-5xl space-y-14 px-4 py-14 sm:px-6">
        <section className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
          {x.points.map((q) => (
            <div key={q.title} className="flex gap-4">
              <Icon name="check" className="mt-0.5 size-5 shrink-0 text-emerald-600" />
              <div>
                <h2 className="font-semibold">{q.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{q.body}</p>
              </div>
            </div>
          ))}
        </section>
        <section>
          <h2 className="text-xl font-bold">{t.stepsTitle}</h2>
          <ol className="mt-5 space-y-3 text-sm">
            {t.steps.map((s, i) => (
              <li key={s} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
                <span className="pt-0.5">{s}</span>
              </li>
            ))}
          </ol>
          <p className="mt-5 text-sm text-slate-600">{t.rules}</p>
        </section>
        <section id="inquiry" className="scroll-mt-24">
          <Card className="space-y-5 p-6 sm:p-8">
            <div>
              <h2 className="text-xl font-bold">{t.formTitle}</h2>
              <p className="mt-1 text-sm text-slate-600">{t.formHelp}</p>
            </div>
            <InquiryForm orgType={p.key} lang={lang} dict={dict} />
          </Card>
        </section>
        <p className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {ORG_PAGES.filter((o) => o.slug !== type).map((o) => (
            <Link key={o.slug} href={`/${lang}/for/${o.slug}`} className="text-brand-700 hover:underline">
              {t.pages[o.key].link} →
            </Link>
          ))}
        </p>
      </div>
    </>
  );
}
