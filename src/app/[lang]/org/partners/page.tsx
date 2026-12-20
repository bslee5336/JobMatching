import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth/org";
import { requestPartnership, setPartnership } from "@/app/actions/linkage";
import { nextPartnershipStatuses, type PartnerSide } from "@/lib/domain/workflow";
import { partnerMetrics } from "@/lib/domain/metrics";
import { orgName } from "@/lib/opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill, type Tone } from "@/components/Pill";
import { Alert } from "@/components/form";
import { Card, btn } from "@/components/ui";

// 유학원–대학 제휴 관리 (SA-06, UN-04)
export default async function PartnersPage({ params }: PageProps<"/[lang]/org/partners">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.partners.title} subtitle={dict.partners.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Partners lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

const tone = (s: string) => (s === "ACTIVE" ? "emerald" : s === "REQUESTED" ? "amber" : "slate") as Tone;

function Actions({ id, status, side, dict }: { id: string; status: string; side: PartnerSide; dict: Dictionary }) {
  const t = dict.partners;
  const next = nextPartnershipStatuses(status, side).filter((s) => s !== "REQUESTED");
  if (next.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {next.map((to) => (
        <form key={to} action={setPartnership}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="to" value={to} />
          <button className={`${btn.base} h-8 px-3 text-xs ${to === "ACTIVE" ? btn.primary : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
            {to === "ENDED" && status === "REQUESTED" ? t.cancelRequest : t.actions[to as keyof typeof t.actions]}
          </button>
        </form>
      ))}
    </div>
  );
}

function RequestButton({ universityOrgId, label }: { universityOrgId: string; label: string }) {
  return (
    <form action={requestPartnership}>
      <input type="hidden" name="universityOrgId" value={universityOrgId} />
      <button className={`${btn.base} ${btn.primary} h-8 px-3 text-xs`}>{label}</button>
    </form>
  );
}

async function Partners({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { org } = await requireOrg(lang);
  const t = dict.partners;
  if (org.type !== "STUDY_AGENCY" && org.type !== "UNIVERSITY") return <EmptyState>{t.unsupported}</EmptyState>;
  if (org.verifyStatus !== "VERIFIED") return <Alert tone="info">{t.notVerified}</Alert>;

  if (org.type === "STUDY_AGENCY") {
    const [universities, partnerships] = await Promise.all([
      db.organization.findMany({ where: { type: "UNIVERSITY", verifyStatus: "VERIFIED" }, orderBy: { nameKo: "asc" } }),
      db.agencyPartnership.findMany({ where: { agencyOrgId: org.id } }),
    ]);
    const byUniv = new Map(partnerships.map((p) => [p.universityOrgId, p]));
    if (universities.length === 0) return <EmptyState>{t.noUniversities}</EmptyState>;
    return (
      <Card className="divide-y">
        {universities.map((u) => {
          const p = byUniv.get(u.id);
          return (
            <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{orgName(u, lang)}</p>
                <p className="text-xs text-slate-500">
                  {u.region}
                  {p?.since && p.status === "ACTIVE" ? ` · ${t.since} ${date(p.since, lang)}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {p && <Pill tone={tone(p.status)}>{t.status[p.status as keyof typeof t.status]}</Pill>}
                {!p || nextPartnershipStatuses(p.status, "AGENCY").includes("REQUESTED") ? (
                  <RequestButton universityOrgId={u.id} label={p ? t.requestAgain : t.request} />
                ) : (
                  <Actions id={p.id} status={p.status} side="AGENCY" dict={dict} />
                )}
              </div>
            </div>
          );
        })}
      </Card>
    );
  }

  // 대학: 받은 요청, 제휴 유학원과 성과 지표
  const partnerships = await db.agencyPartnership.findMany({ where: { universityOrgId: org.id }, include: { agency: true }, orderBy: { updatedAt: "desc" } });
  if (partnerships.length === 0) return <EmptyState>{t.noRequests}</EmptyState>;
  const apps = await db.application.findMany({
    where: { orgId: org.id, submittedByAgencyId: { in: partnerships.map((p) => p.agencyOrgId) } },
    select: { submittedByAgencyId: true, status: true, offer: { select: { id: true } } },
  });
  const cols = ["submitted", "offered", "admitted", "completed", "visaDenied", "withdrawn"] as const;

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-500">{t.metricsNote}</p>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">{t.agency}</th>
              <th className="px-4 py-3 font-medium">{t.statusLabel}</th>
              {cols.map((c) => (
                <th key={c} className="px-3 py-3 text-right font-medium">
                  {t.metrics[c]}
                </th>
              ))}
              <th className="px-3 py-3 text-right font-medium">{t.metrics.admitRate}</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {partnerships.map((p) => {
              const m = partnerMetrics(apps.filter((a) => a.submittedByAgencyId === p.agencyOrgId).map((a) => ({ status: a.status, hadOffer: !!a.offer })));
              return (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{orgName(p.agency, lang)}</p>
                    <p className="text-xs text-slate-500">
                      {p.agency.region}
                      {p.agency.agencyLicenseNo ? ` · ${t.license} ${p.agency.agencyLicenseNo}` : ""}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <Pill tone={tone(p.status)}>{t.status[p.status as keyof typeof t.status]}</Pill>
                  </td>
                  {cols.map((c) => (
                    <td key={c} className="px-3 py-3 text-right tabular-nums">
                      {m[c]}
                    </td>
                  ))}
                  <td className="px-3 py-3 text-right tabular-nums">{m.admitRate === null ? "—" : `${m.admitRate}%`}</td>
                  <td className="px-4 py-3">
                    <Actions id={p.id} status={p.status} side="UNIVERSITY" dict={dict} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
