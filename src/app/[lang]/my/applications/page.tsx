import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireCandidate } from "@/lib/auth/org";
import { loadOpportunityMap, needsVisa, orgName } from "@/lib/opportunities";
import { transitionApplication, transitionEngagement } from "@/app/actions/applications";
import { respondOffer, setDelegation } from "@/app/actions/linkage";
import { delegationKind } from "@/lib/linkage";
import { ProxyConfirmForm } from "@/components/LinkageForms";
import { APPLICATION_PIPELINE, DELEGABLE_ENG, ENGAGEMENT_PIPELINE, canMessage, nextApplicationStatuses, nextEngagementStatuses, nextOfferStatuses } from "@/lib/domain/workflow";
import { OPP_SLUG } from "@/lib/domain/catalog";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, fill } from "@/lib/format";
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
    db.application.findMany({ where: { candidateId: profile.id }, orderBy: { updatedAt: "desc" }, include: { offer: true } }),
    db.agencyEngagement.findMany({
      where: { candidateId: profile.id },
      orderBy: { updatedAt: "desc" },
      include: { service: { select: { id: true, title: true } }, agency: { select: { nameKo: true, nameVi: true, nameEn: true } } },
    }),
  ]);
  const opps = await loadOpportunityMap(apps);
  const delegations = new Set(
    (await db.consent.findMany({ where: { userId: user.id, kind: { startsWith: "AGENCY_DELEGATION:" }, revokedAt: null }, select: { kind: true } })).map((c) => c.kind),
  );
  const l = dict.linkage;
  const agencyIds = [...new Set(apps.map((a) => a.submittedByAgencyId).filter((x): x is string => !!x))];
  const agencies = new Map((await db.organization.findMany({ where: { id: { in: agencyIds } }, select: { id: true, nameKo: true, nameVi: true, nameEn: true } })).map((o) => [o.id, o]));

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
                {a.submittedByAgencyId && agencies.get(a.submittedByAgencyId) && (
                  <p className="text-xs text-violet-700">
                    {l.viaAgency}: {orgName(agencies.get(a.submittedByAgencyId)!, lang)}
                  </p>
                )}
                {a.status === "PENDING_STUDENT" ? (
                  <ProxyConfirmForm id={a.id} dict={dict} />
                ) : (
                  <Pipeline steps={APPLICATION_PIPELINE(visa)} current={a.status} labels={e.appStatus} />
                )}
                {a.offer && ["OPEN", "ACCEPTED"].includes(a.offer.status) && (
                  <div className="space-y-2 rounded-xl border border-brand-100 bg-brand-50/60 p-4 text-sm">
                    <p className="font-semibold text-brand-900">
                      {l.offerTitle} · {l.offerStatus[a.offer.status as keyof typeof l.offerStatus]}
                    </p>
                    <ul className="list-disc space-y-0.5 pl-5 text-slate-700">
                      {a.offer.minTopik && <li>TOPIK {a.offer.minTopik}+</li>}
                      {a.offer.minIelts && <li>IELTS {a.offer.minIelts}+</li>}
                      {a.offer.scholarshipPct && <li>{fill(l.scholarshipLine, { pct: a.offer.scholarshipPct })}</li>}
                      {a.offer.deadline && <li>{fill(l.deadlineLine, { date: date(a.offer.deadline, lang) })}</li>}
                    </ul>
                    {a.offer.note && <p className="whitespace-pre-wrap text-slate-600">{a.offer.note}</p>}
                    <p className="text-xs text-slate-500">{a.offer.status === "OPEN" ? l.offerCandidateHelp : l.offerAcceptedHelp}</p>
                    {nextOfferStatuses(a.offer.status, "CANDIDATE").length > 0 && (
                      <div className="flex gap-2">
                        <ActionButton action={respondOffer} id={a.offer.id} to="ACCEPTED" label={l.acceptOffer} />
                        <ActionButton action={respondOffer} id={a.offer.id} to="DECLINED" label={l.declineOffer} danger />
                      </div>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                  <span>
                    {t.appliedAt} {date(a.submittedAt ?? a.createdAt, lang)} · {t.updatedAt} {date(a.updatedAt, lang)}
                  </span>
                  <div className="flex gap-2">
                    {canMessage("app", a.status) && (
                      <Link href={`/${lang}/messages/app/${a.id}`} className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>
                        {dict.messages.open}
                      </Link>
                    )}
                    {next.includes("ACCEPTED") && !(a.offer && a.offer.status !== "MET") && <ActionButton action={transitionApplication} id={a.id} to="ACCEPTED" label={t.accept} />}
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
                  <div className="flex gap-2">
                    {canMessage("eng", g.status) && (
                      <Link href={`/${lang}/messages/eng/${g.id}`} className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>
                        {dict.messages.open}
                      </Link>
                    )}
                    {next.includes("CANCELLED") && <ActionButton action={transitionEngagement} id={g.id} to="CANCELLED" label={t.cancel} danger />}
                  </div>
                </div>
                {DELEGABLE_ENG.includes(g.status) && (
                  <form action={setDelegation} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                    <input type="hidden" name="engagementId" value={g.id} />
                    <input type="hidden" name="grant" value={delegations.has(delegationKind(g.agencyOrgId)) ? "0" : "1"} />
                    <span className="max-w-xl">{delegations.has(delegationKind(g.agencyOrgId)) ? l.delegatedHelp : l.delegateHelp}</span>
                    <button className={`${btn.base} h-8 px-3 text-xs ${delegations.has(delegationKind(g.agencyOrgId)) ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50" : btn.primary}`}>
                      {delegations.has(delegationKind(g.agencyOrgId)) ? l.revokeDelegation : l.grantDelegation}
                    </button>
                  </form>
                )}
              </Card>
            );
          })}
        </section>
      )}
    </div>
  );
}
