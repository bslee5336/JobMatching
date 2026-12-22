import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { listOpenPathways } from "@/lib/pathways";
import { orgName } from "@/lib/opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { fill, money } from "@/lib/format";
import { EmptyState, PageHeader } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card, Icon, btn } from "@/components/ui";

// 통합 경로: 어학연수 → 학위과정 → (졸업 후) 한국 취업
export async function generateMetadata({ params }: PageProps<"/[lang]/pathways">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return pageMeta(lang, "/pathways", dict.pathway.title, dict.pathway.subtitle);
}

export default async function PathwaysPage({ params }: PageProps<"/[lang]/pathways">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.pathway.title} subtitle={dict.pathway.subtitle} />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />}>
        <List lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function List({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.pathway;
  const e = dict.enums;
  const rows = await listOpenPathways();
  if (rows.length === 0) return <EmptyState>{t.publicEmpty}</EmptyState>;
  return (
    <div className="space-y-4">
      {rows.map((pw) => (
        <Card key={pw.id} className="space-y-4 p-5 sm:p-6">
          <div>
            <p className="text-xs text-slate-500">
              {orgName(pw.org, lang)} · {pw.org.region}
            </p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">{pw.title}</h2>
            {pw.description && <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-slate-600">{pw.description}</p>}
          </div>
          <ol className="grid gap-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr] sm:items-stretch">
            <li className="rounded-xl border border-brand-100 bg-brand-50/50 p-3 text-sm">
              <Pill tone="brand">1 · {e.studyLevel.LANG}</Pill>
              <p className="mt-2 font-medium">{pw.lang.title}</p>
              <p className="text-xs text-slate-500">
                {pw.lang.intake}
                {pw.lang.durationWeeks ? ` · ${pw.lang.durationWeeks} ${dict.opp.weeks}` : ""} · {money(pw.lang.tuitionKrwPerSem, "KRW", lang)}
                {dict.opp.perSem}
              </p>
            </li>
            <li className="hidden place-items-center sm:grid">
              <Icon name="arrow" className="size-5 text-slate-400" />
            </li>
            <li className="rounded-xl border border-violet-100 bg-violet-50/50 p-3 text-sm">
              <Pill tone="violet">2 · {e.studyLevel[pw.degree.level as keyof typeof e.studyLevel] ?? pw.degree.level}</Pill>
              <p className="mt-2 font-medium">{pw.degree.title}</p>
              <p className="text-xs text-slate-500">
                {pw.degree.major ? `${pw.degree.major} · ` : ""}
                {pw.minTopik ? fill(t.condition, { n: pw.minTopik }) : t.useDegreeReq}
              </p>
            </li>
            <li className="hidden place-items-center sm:grid">
              <Icon name="arrow" className="size-5 text-slate-400" />
            </li>
            <li className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 text-sm">
              <Pill tone="emerald">3 · {t.step3}</Pill>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{t.step3Help}</p>
            </li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <Link href={`/${lang}/opportunities/programs/${pw.lang.id}`} className={`${btn.base} ${btn.primary} ${btn.md}`}>
              {t.applyStart}
            </Link>
            <Link href={`/${lang}/opportunities/programs/${pw.degree.id}`} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
              {t.viewDegree}
            </Link>
          </div>
        </Card>
      ))}
    </div>
  );
}
