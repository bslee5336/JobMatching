import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireCandidate } from "@/lib/auth/org";
import { loadOpportunityMap, needsVisa, orgName } from "@/lib/opportunities";
import { transitionApplication, transitionEngagement } from "@/app/actions/applications";
import { APPLICATION_PIPELINE, ENGAGEMENT_PIPELINE, nextApplicationStatuses, nextEngagementStatuses } from "@/lib/domain/workflow";
import { OPP_SLUG } from "@/lib/domain/catalog";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill, statusTone } from "@/components/Pill";
import { Pipeline } from "@/components/Pipeline";
import { Card, btn } from "@/components/ui";

export default async function MyApplicationsPage({ params }: PageProps<"/[lang]/my/applications">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.myApps.title} subtitle={dict.myApps.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <MyApplications lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

function ActionButton({ action, id, to, label, danger }: { action: (fd: FormData) => Promise<void>; id: string; to: string; label: string; danger?: boolean }) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="to" value={to} />
      <button
        className={`${btn.base} h-8 px-3 text-xs ${danger ? "border border-red-200 bg-white text-red-600 hover:bg-red-50" : `${btn.primary}`}`}
      >
        {label}
      </button>
    </form>
  );
}

async function MyApplications({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await requireCandidate(lang);
  const profile = await db.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!profile) notFound();
  const t = dict.myApps;
  const e = dict.enums;

  const [apps, engagements] = await Promise.all([
    db.application.findMany({ where: { candidateId: profile.id }, orderBy: { updatedAt: "desc" } }),
    db.agencyEngagement.findMany({
      where: { candidateId: profile.id },
      orderBy: { updatedAt: "desc" },
      include: { service: { select: { id: true, title: true } }, agency: { select: { nameKo: true, nameVi: true, nameEn: true } } },
    }),
  ]);
  const opps = await loadOpportunityMap(apps);

  if (apps.length === 0 && engagements.length === 0) {
    return (
      <EmptyState
        action={
          <Link href={`/${lang}/opportunities`} className={`${btn.base} ${btn.primary} ${btn.md}`}>
            {t.browse}
          </Link>
        }
      >
        {t.empty}
      </EmptyState>
    );
  }

  return (
    <div className="space-y-8">
      {apps.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{t.applications}</h2>
          {apps.map((a) => {
            const opp = opps.get(a.oppId);
            const visa = opp ? needsVisa(opp) : a.oppType === "UNIV_PROGRAM";
            const next = nextApplicationStatuses(a.status, "CANDIDATE", visa);
            return (
              <Card key={a.id} className="space-y-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">
                      {e.oppType[a.oppType]} · {opp ? orgName(opp.data.org, lang) : "—"}
                    </p>
                    {opp ? (
                      <Link href={`/${lang}/opportunities/${OPP_SLUG[a.oppType]}/${a.oppId}`} className="mt-1 block font-semibold hover:text-brand-700">
                        {opp.data.title}
                      </Link>
                    ) : (
                      <p className="mt-1 font-semibold">—</p>
                    )}
                  </div>
                  <Pill tone={statusTone(a.status)}>{e.appStatus[a.status as keyof typeof e.appStatus] ?? a.status}</Pill>
                </div>
                <Pipeline steps={APPLICATION_PIPELINE(visa)} current={a.status} labels={e.appStatus} />
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                  <span>
                    {t.appliedAt} {date(a.submittedAt ?? a.createdAt, lang)} · {t.updatedAt} {date(a.updatedAt, lang)}
                  </span>
                  <div className="flex gap-2">
                    {next.includes("ACCEPTED") && <ActionButton action={transitionApplication} id={a.id} to="ACCEPTED" label={t.accept} />}
                    {next.includes("WITHDRAWN") && <ActionButton action={transitionApplication} id={a.id} to="WITHDRAWN" label={t.withdraw} danger />}
                  </div>
                </div>
              </Card>
            );
          })}
        </section>
      )}

      {engagements.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{t.consultations}</h2>
          {engagements.map((g) => {
            const next = nextEngagementStatuses(g.status, "CANDIDATE");
            return (
              <Card key={g.id} className="space-y-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">{orgName(g.agency, lang)}</p>
                    <Link href={`/${lang}/opportunities/agencies/${g.service.id}`} className="mt-1 block font-semibold hover:text-brand-700">
                      {g.service.title}
                    </Link>
                  </div>
                  <Pill tone={statusTone(g.status)}>{e.engStatus[g.status as keyof typeof e.engStatus] ?? g.status}</Pill>
                </div>
                <Pipeline steps={ENGAGEMENT_PIPELINE} current={g.status} labels={e.engStatus} />
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                  <span>
                    {t.appliedAt} {date(g.createdAt, lang)} · {t.updatedAt} {date(g.updatedAt, lang)}
                  </span>
                  {next.includes("CANCELLED") && <ActionButton action={transitionEngagement} id={g.id} to="CANCELLED" label={t.cancel} danger />}
                </div>
              </Card>
            );
          })}
        </section>
      )}
    </div>
  );
}
