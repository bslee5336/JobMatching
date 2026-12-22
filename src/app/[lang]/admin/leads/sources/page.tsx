import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { syncNow, updateFeed } from "@/app/actions/leads";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime, fill } from "@/lib/format";
import { LEAD_SOURCES } from "@/lib/domain/leads";
import { sourceReady, work24Keywords } from "@/lib/leads/sources";
import { lastRuns } from "@/lib/leads/sync";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { FeedForm, IeqasForm } from "@/components/LeadForms";
import { FormSection } from "@/components/form";
import { Card, btn } from "@/components/ui";

// Phase 9 데이터 출처: 연결 상태·수집 결과·지금 가져오기, 피드 등록, 인증대학 명단 반영
export default async function LeadSourcesPage({ params }: PageProps<"/[lang]/admin/leads/sources">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title={dict.leads.sourcesTitle}
        subtitle={dict.leads.sourcesSubtitle}
        actions={
          <Link href={`/${lang}/admin/leads`} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
            {dict.leads.title}
          </Link>
        }
      />
      <Suspense fallback={<PageSkeleton />}>
        <Sources lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Sources({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await requireAdmin(lang);
  const t = dict.leads;
  const [states, feeds] = await Promise.all([
    Promise.all(LEAD_SOURCES.map(async (s) => ({ s, ready: await sourceReady(s), ...(await lastRuns(s)) }))),
    db.feedSource.findMany({ orderBy: { createdAt: "asc" } }),
  ]);
  return (
    <div className="space-y-6">
      <Card className="divide-y">
        {states.map(({ s, ready, last }) => (
          <div key={s} className="flex flex-wrap items-start justify-between gap-4 p-5">
            <div className="max-w-2xl min-w-0 space-y-1.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">{t.sources[s]}</h2>
                <Pill tone={ready ? "emerald" : "amber"}>{ready ? t.ready : t.notReady}</Pill>
              </div>
              <p className="text-slate-600">{fill(t.sourceDesc[s], { keywords: work24Keywords().join(", ") })}</p>
              {!ready && <p className="text-amber-900">{t.setup[s]}</p>}
              <p className="text-slate-500">
                {last ? (
                  <>
                    <span className={last.status === "ERROR" ? "font-medium text-red-700" : ""}>{t.run[last.status as keyof typeof t.run]}</span> · {dateTime(last.startedAt, lang)}
                    {last.status === "OK" && ` · ${fill(t.stats, { fetched: last.fetched, created: last.created, updated: last.updated, expired: last.expired })}`}
                  </>
                ) : (
                  t.never
                )}
              </p>
              {last?.error && <p className="break-words text-red-700">{last.error}</p>}
            </div>
            {ready && (
              <form action={syncNow}>
                <input type="hidden" name="source" value={s} />
                <button className={`${btn.base} ${btn.secondary} ${btn.md}`}>{t.syncNow}</button>
              </form>
            )}
          </div>
        ))}
      </Card>

      <FormSection title={t.feedsTitle}>
        <p className="mb-4 text-sm text-slate-600">{t.feedsHint}</p>
        {feeds.length > 0 && (
          <ul className="mb-6 divide-y rounded-xl border text-sm">
            {feeds.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">
                    {f.name} {!f.active && <Pill>{t.feedPaused}</Pill>}
                  </p>
                  <p className="text-xs break-all text-slate-500">{f.url}</p>
                  {f.keywords.length > 0 && <p className="text-xs text-slate-500">{f.keywords.join(", ")}</p>}
                  {f.lastError && <p className="text-xs text-red-700">{f.lastError}</p>}
                </div>
                <form action={updateFeed} className="flex gap-2">
                  <input type="hidden" name="id" value={f.id} />
                  <button name="op" value={f.active ? "off" : "on"} className={`${btn.base} ${btn.secondary} h-9 px-3 text-xs`}>
                    {f.active ? t.feedOff : t.feedOn}
                  </button>
                  <button name="op" value="delete" className={`${btn.base} ${btn.secondary} h-9 px-3 text-xs`}>
                    {t.feedDelete}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <FeedForm dict={dict} />
      </FormSection>

      <FormSection title={t.ieqasTitle}>
        <p className="mb-4 text-sm text-slate-600">{t.ieqasHint}</p>
        <IeqasForm dict={dict} />
      </FormSection>
    </div>
  );
}
