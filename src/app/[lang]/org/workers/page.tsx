import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth/org";
import { workerCount } from "@/lib/billing";
import { limitsOf } from "@/lib/domain/billing";
import { laborKind } from "@/lib/labor";
import { cancelRegistration, resendClaimCode, startDeployment } from "@/app/actions/labor";
import { loadOpportunityMap, orgName } from "@/lib/opportunities";
import { DEPLOYABLE_APP } from "@/lib/domain/workflow";
import { mailConfigured } from "@/lib/notify/mail";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { ageOf, date, fill } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill, statusTone } from "@/components/Pill";
import { RegisterWorkerForm } from "@/components/LaborForms";
import { DeploymentTracker } from "@/components/DeploymentTracker";
import { VideoPlayer } from "@/components/VideoPlayer";
import { DocumentList } from "@/components/DocumentList";
import { PlanNotice } from "@/components/PlanNotice";
import { Alert } from "@/components/form";
import { Card, btn } from "@/components/ui";

// 인력송출 파트너: 근로자 대리 등록(LA-02), 위임받은 근로자의 한국 취업 진행, 송출 절차(LA-03)
export default async function WorkersPage({ params }: PageProps<"/[lang]/org/workers">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.labor.title} subtitle={dict.labor.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Workers lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Workers({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { org } = await requireOrg(lang);
  const t = dict.labor;
  const e = dict.enums;
  if (org.type !== "LABOR_AGENT") return <EmptyState>{t.unsupported}</EmptyState>;
  if (org.verifyStatus !== "VERIFIED") return <Alert tone="info">{t.notVerified}</Alert>;

  const [pending, delegations, used] = await Promise.all([
    db.proxyRegistration.findMany({ where: { orgId: org.id, claimedAt: null }, orderBy: { createdAt: "desc" }, include: { user: { select: { name: true, email: true } } } }),
    db.consent.findMany({ where: { kind: laborKind(org.id), revokedAt: null }, orderBy: { grantedAt: "desc" }, select: { userId: true, grantedAt: true } }),
    workerCount(org.id),
  ]);
  const limit = limitsOf(org).workers;
  const profiles = await db.candidateProfile.findMany({
    where: { userId: { in: delegations.map((d) => d.userId) }, user: { status: "ACTIVE" } },
    include: { user: { select: { name: true, email: true } }, languageScores: true, documents: { orderBy: { createdAt: "desc" } }, transcript: true, applications: { where: { oppType: "JOB" }, orderBy: { updatedAt: "desc" }, include: { deployment: true } } },
  });
  const byUser = new Map(profiles.map((p) => [p.userId, p]));
  const opps = await loadOpportunityMap(profiles.flatMap((p) => p.applications));

  return (
    <div className="space-y-8">
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{t.registerTitle}</h2>
          <span className="text-xs text-slate-500">{fill(t.usage, { n: used, limit })}</span>
        </div>
        <p className="text-sm text-slate-600">{t.registerHelp}</p>
        {!mailConfigured() ? (
          <Alert tone="info">{t.errors.mailRequired}</Alert>
        ) : used >= limit ? (
          <PlanNotice lang={lang} dict={dict} text={t.errors.limit} />
        ) : (
          <details className="rounded-xl border p-4">
            <summary className="cursor-pointer text-sm font-medium text-brand-700">{t.openForm}</summary>
            <div className="mt-4">
              <RegisterWorkerForm dict={dict} />
            </div>
          </details>
        )}
      </Card>

      {pending.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{t.pendingTitle}</h2>
          <Card className="divide-y text-sm">
            {pending.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="font-medium">{r.user.name}</span> <span className="text-xs text-slate-500">· {r.user.email}</span>
                  <span className="block text-xs text-slate-500">
                    {fill(t.sentOn, { date: date(r.sentAt, lang) })} · {r.expiresAt < new Date() ? t.expired : fill(t.expiresOn, { date: date(r.expiresAt, lang) })}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <Pill tone="amber">{t.waitingClaim}</Pill>
                  <form action={resendClaimCode}>
                    <input type="hidden" name="id" value={r.id} />
                    <button className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>{t.resend}</button>
                  </form>
                  <form action={cancelRegistration}>
                    <input type="hidden" name="id" value={r.id} />
                    <button className="text-xs text-red-600 hover:underline">{t.cancelRegistration}</button>
                  </form>
                </span>
              </div>
            ))}
          </Card>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{t.workersTitle}</h2>
        {delegations.length === 0 ? (
          <EmptyState>{t.noWorkers}</EmptyState>
        ) : (
          delegations.map((d) => {
            const p = byUser.get(d.userId);
            if (!p) return null;
            const age = ageOf(p.birthDate);
            const topik = Math.max(0, ...p.languageScores.filter((s) => s.test.startsWith("TOPIK")).map((s) => s.level ?? 0));
            const krApps = p.applications.filter((a) => {
              const o = opps.get(a.oppId);
              return o?.type === "JOB" && o.data.workCountry === "KR";
            });
            return (
              <Card key={d.userId} className="space-y-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{p.user.name}</p>
                    <p className="text-xs text-slate-500">
                      {[p.user.email, p.phone, age !== null ? fill(dict.orgApps.age, { age }) : null, p.residence, p.highestEdu ? e.edu[p.highestEdu as keyof typeof e.edu] : null, topik ? `TOPIK ${topik}` : null].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <span className="text-xs text-slate-500">{fill(t.delegatedOn, { date: date(d.grantedAt, lang) })}</span>
                </div>
                {/* 위임받은 송출기관은 비자 서류 준비를 위해 모든 서류를 본다 */}
                {(p.documents.length > 0 || p.videoFile) && (
                  <details className="rounded-xl border border-slate-100 p-2">
                    <summary className="cursor-pointer px-1 text-xs font-medium text-brand-700">{fill(dict.docs.viewAll, { n: p.documents.length })}</summary>
                    <div className="mt-2 space-y-2">
                      <DocumentList docs={p.documents} dict={dict} lang={lang} />
                      {p.videoFile && <VideoPlayer candidateId={p.id} videoFile={p.videoFile} transcript={p.transcript} lang={lang} dict={dict} />}
                    </div>
                  </details>
                )}
                {krApps.length === 0 ? (
                  <p className="text-xs text-slate-500">{t.noKrApps}</p>
                ) : (
                  <ul className="space-y-3">
                    {krApps.map((a) => {
                      const o = opps.get(a.oppId);
                      const dep = a.deployment && a.deployment.status !== "CANCELLED" ? a.deployment : null;
                      return (
                        <li key={a.id} className="space-y-2 rounded-xl border border-slate-100 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <span className="min-w-0">
                              <span className="font-medium">{o?.data.title ?? "—"}</span>
                              <span className="text-xs text-slate-500"> · {o ? orgName(o.data.org, lang) : ""}</span>
                            </span>
                            <Pill tone={statusTone(a.status)}>{e.appStatus[a.status as keyof typeof e.appStatus] ?? a.status}</Pill>
                          </div>
                          {dep ? (
                            <DeploymentTracker dep={dep} dict={dict} lang={lang} editable />
                          ) : DEPLOYABLE_APP.includes(a.status) ? (
                            <form action={startDeployment}>
                              <input type="hidden" name="applicationId" value={a.id} />
                              <button className={`${btn.base} ${btn.primary} h-8 px-3 text-xs`}>{t.startDeployment}</button>
                            </form>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            );
          })
        )}
      </section>
    </div>
  );
}
