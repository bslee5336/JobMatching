import Link from "next/link";
import { declineInvitation } from "@/app/actions/hiring";
import { saveReview } from "@/app/actions/reviews";
import { canReview } from "@/lib/domain/trust";
import { Stars } from "@/components/AgencyTrust";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireCandidate } from "@/lib/auth/org";
import { loadOpportunityMap, needsVisa, orgName } from "@/lib/opportunities";
import { transitionApplication, transitionEngagement } from "@/app/actions/applications";
import { respondOffer, setDelegation } from "@/app/actions/linkage";
import { delegationKind } from "@/lib/linkage";
import { ProxyConfirmForm } from "@/components/LinkageForms";
import { LaborDelegationForm } from "@/components/LaborForms";
import { PathwayProgressForm } from "@/components/PathwayForms";
import { DeploymentTracker } from "@/components/DeploymentTracker";
import { revokeLaborDelegation } from "@/app/actions/labor";
import { LABOR_PREFIX } from "@/lib/labor";
import { DEPLOYABLE_APP, pathwayNextStep } from "@/lib/domain/workflow";
import { toCandidateFacts, getCandidateProfile } from "@/lib/candidate";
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

  const [allInvites, apps, engagements] = await Promise.all([
    db.invitation.findMany({ where: { candidateId: profile.id, status: "PENDING", expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, include: { org: { select: { nameKo: true, nameVi: true, nameEn: true } } } }),
    db.application.findMany({ where: { candidateId: profile.id }, orderBy: { updatedAt: "desc" }, include: { offer: true, pathway: true, deployment: true } }),
    db.agencyEngagement.findMany({
      where: { candidateId: profile.id },
      orderBy: { updatedAt: "desc" },
      include: { service: { select: { id: true, title: true } }, agency: { select: { nameKo: true, nameVi: true, nameEn: true } }, review: true },
    }),
  ]);
  // 유학원 대행 등 다른 길로 이미 지원한 항목은 제안에서 뺀다
  const invites = allInvites.filter((i) => !apps.some((a) => a.oppId === i.oppId));
  const [opps, inviteOpps] = await Promise.all([loadOpportunityMap(apps), loadOpportunityMap(invites)]);
  const delegations = new Set(
    (await db.consent.findMany({ where: { userId: user.id, kind: { startsWith: "AGENCY_DELEGATION:" }, revokedAt: null }, select: { kind: true } })).map((c) => c.kind),
  );
  const l = dict.linkage;
  const agencyIds = [...new Set(apps.map((a) => a.submittedByAgencyId).filter((x): x is string => !!x))];
  const agencies = new Map((await db.organization.findMany({ where: { id: { in: agencyIds } }, select: { id: true, nameKo: true, nameVi: true, nameEn: true } })).map((o) => [o.id, o]));
  // 송출 파트너 (LA): 위임한 기관과 위임할 수 있는 인가 기관
  const laborIds = (await db.consent.findMany({ where: { userId: user.id, kind: { startsWith: LABOR_PREFIX }, revokedAt: null }, select: { kind: true } })).map((c) => c.kind.slice(LABOR_PREFIX.length));
  const laborAgents = await db.organization.findMany({ where: { type: "LABOR_AGENT", verifyStatus: "VERIFIED" }, select: { id: true, nameKo: true, nameVi: true, nameEn: true, region: true }, orderBy: { nameKo: "asc" } });
  const agentName = new Map(laborAgents.map((o) => [o.id, orgName(o, lang)]));
  const full = await getCandidateProfile(user.id);
  const topik = full ? toCandidateFacts(full, user.locale).topikLevel : null;
  const appByOpp = new Map(apps.map((a) => [a.oppId, a]));

  if (apps.length === 0 && engagements.length === 0 && invites.length === 0) {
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
      {invites.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{dict.hiring.received}</h2>
          {invites.map((i) => (
            <Card key={i.id} className="space-y-3 border-brand-100 p-5">
              <div>
                <p className="text-xs text-slate-500">
                  {orgName(i.org, lang)} · {fill(dict.hiring.until, { date: date(i.expiresAt, lang) })}
                </p>
                <p className="mt-1 font-semibold">{inviteOpps.get(i.oppId)?.data.title ?? "—"}</p>
              </div>
              {i.message && <p className="rounded-xl bg-slate-50 p-3 text-sm whitespace-pre-line text-slate-700">{i.message}</p>}
              <p className="text-xs text-slate-500">{dict.hiring.receivedHelp}</p>
              <div className="flex flex-wrap gap-2">
                <Link href={`/${lang}/opportunities/${OPP_SLUG[i.oppType]}/${i.oppId}`} className={`${btn.base} ${btn.primary} h-9 px-3 text-xs`}>
                  {dict.hiring.reviewApply}
                </Link>
                <form action={declineInvitation}>
                  <input type="hidden" name="id" value={i.id} />
                  <button className={`${btn.base} ${btn.secondary} h-9 px-3 text-xs`}>{dict.hiring.decline}</button>
                </form>
              </div>
            </Card>
          ))}
        </section>
      )}
      {laborIds.length > 0 && (
        <Card className="space-y-2 p-5 text-sm">
          <p className="font-semibold">{dict.labor.myAgents}</p>
          <ul className="space-y-2">
            {laborIds.map((id) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                <span>{agentName.get(id) ?? "—"}</span>
                <form action={revokeLaborDelegation}>
                  <input type="hidden" name="orgId" value={id} />
                  <button className="text-xs text-red-600 hover:underline">{dict.labor.revoke}</button>
                </form>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">{dict.labor.myAgentsHelp}</p>
        </Card>
      )}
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
                {a.pathway && (
                  <p className="text-xs text-violet-700">
                    {dict.pathway.label}: {a.pathway.title} · {a.oppId === a.pathway.langProgramId ? dict.pathway.step1 : dict.pathway.step2}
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
                {a.pathway && a.oppId === a.pathway.langProgramId && (() => {
                  const pw = a.pathway;
                  const degreeApp = appByOpp.get(pw.degreeProgramId);
                  if (degreeApp) return null;
                  const step = pathwayNextStep(pw, a.status, topik);
                  return (
                    <div className="space-y-2 rounded-xl border border-violet-100 bg-violet-50/60 p-3 text-sm">
                      <p className="font-medium text-violet-900">{dict.pathway.nextTitle}</p>
                      {step.ready ? (
                        <PathwayProgressForm applicationId={a.id} orgName={opp ? orgName(opp.data.org, lang) : ""} dict={dict} />
                      ) : (
                        <p className="text-xs text-slate-600">{step.reason === "TOPIK" ? fill(dict.pathway.needTopik, { n: pw.minTopik ?? 0, current: topik ?? 0 }) : dict.pathway.needLangDone}</p>
                      )}
                    </div>
                  );
                })()}
                {opp?.type === "JOB" && opp.data.workCountry === "KR" && DEPLOYABLE_APP.includes(a.status) && (
                  a.deployment && a.deployment.status !== "CANCELLED" ? (
                    <DeploymentTracker dep={a.deployment} agentName={agentName.get(a.deployment.agentOrgId)} dict={dict} lang={lang} />
                  ) : laborIds.length > 0 ? (
                    <p className="rounded-xl bg-sky-50 p-3 text-xs text-sky-900">{fill(dict.labor.waitingAgent, { agent: laborIds.map((id) => agentName.get(id) ?? "").join(", ") })}</p>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-sky-100 bg-sky-50/60 p-3 text-sm">
                      <p className="font-medium text-sky-900">{dict.labor.needAgentTitle}</p>
                      <p className="text-xs text-slate-600">{dict.labor.needAgentHelp}</p>
                      <LaborDelegationForm agents={laborAgents.map((o) => ({ id: o.id, label: `${orgName(o, lang)} · ${o.region}` }))} dict={dict} />
                    </div>
                  )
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
                {canReview(g.status) && (
                  <details open={!g.review} className="rounded-xl bg-amber-50/60 p-3 text-sm">
                    <summary className="cursor-pointer text-xs font-medium text-amber-900">{g.review ? dict.trust.editReview : dict.trust.writeReview}</summary>
                    {g.review?.hidden ? (
                      <p className="mt-2 text-xs text-red-700">
                        {dict.trust.hidden}: {g.review.hiddenReason}
                      </p>
                    ) : (
                      <form action={saveReview} className="mt-3 space-y-2">
                        <input type="hidden" name="engagementId" value={g.id} />
                        <div className="flex flex-wrap gap-3" role="radiogroup" aria-label={dict.trust.rating}>
                          {[5, 4, 3, 2, 1].map((n) => (
                            <label key={n} className="flex items-center gap-1">
                              <input type="radio" name="rating" value={n} required defaultChecked={g.review?.rating === n} className="size-4 accent-amber-500" />
                              <Stars n={n} className="size-3.5" />
                            </label>
                          ))}
                        </div>
                        <textarea name="comment" maxLength={1000} defaultValue={g.review?.comment ?? ""} placeholder={dict.trust.commentPh} className="min-h-20 w-full rounded-xl border bg-white p-3 text-sm" />
                        <p className="text-xs text-slate-500">{dict.trust.publicNote}</p>
                        <button className={`${btn.base} ${btn.primary} h-8 px-3 text-xs`}>{dict.trust.submitReview}</button>
                      </form>
                    )}
                  </details>
                )}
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
