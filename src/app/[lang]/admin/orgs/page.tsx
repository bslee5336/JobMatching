import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { StatusBadge } from "@/components/StatusBadge";
import { missingOrgDocs } from "@/lib/domain/orgDocs";
import { seenNames } from "@/lib/domain/orgProfile";
import { followUpWhere } from "@/lib/orgReview";
import { decideOrgName } from "@/app/actions/orgProfile";
import { OrgDocList } from "@/components/OrgDocList";
import { ReviewForm } from "@/components/ReviewForm";
import { Card, Icon } from "@/components/ui";

const STATUSES = ["PENDING", "VERIFIED", "REJECTED"] as const;
type Status = (typeof STATUSES)[number];

export default async function AdminOrgsPage({ params, searchParams }: PageProps<"/[lang]/admin/orgs">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />}>
        <OrgReview lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function OrgReview({
  lang,
  dict,
  searchParams,
}: {
  lang: Locale;
  dict: Dictionary;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin(lang);
  const sp = await searchParams;
  const raw = typeof sp.status === "string" ? sp.status : "PENDING";
  const status = (STATUSES as readonly string[]).includes(raw) ? (raw as Status) : raw === "ALL" || raw === "DOCS" ? null : "PENDING";
  // DOCS: 이미 인증된 기관이 새로 올린 서류나 이름 변경 요청
  const docsTab = raw === "DOCS";
  const docsWhere = followUpWhere;
  const active = docsTab ? "DOCS" : (status ?? "ALL");

  const orgs = await db.organization.findMany({
    where: docsTab ? docsWhere : status ? { verifyStatus: status } : undefined,
    orderBy: { createdAt: "asc" },
    include: { documents: { orderBy: { createdAt: "desc" } }, members: { where: { role: "OWNER" }, include: { user: { select: { name: true, email: true } } } } },
  });

  const counts = Object.fromEntries(
    (await db.organization.groupBy({ by: ["verifyStatus"], _count: true })).map((g) => [g.verifyStatus, g._count]),
  ) as Partial<Record<Status, number>>;
  const docsCount = await db.organization.count({ where: docsWhere });
  const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);

  const t = dict.admin;
  const tabs: { key: string; label: string; count: number }[] = [
    ...STATUSES.map((s) => ({ key: s, label: dict.dashboard.status[s], count: counts[s] ?? 0 })),
    { key: "DOCS", label: dict.orgDocs.adminTab, count: docsCount },
    { key: "ALL", label: t.filterAll, count: total },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-brand-600 text-white">
          <Icon name="shield" />
        </span>
        <h1 className="text-2xl font-bold tracking-tight">{t.orgReviewTitle}</h1>
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={`/${lang}/admin/orgs?status=${tab.key}`}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 font-medium transition ${
              active === tab.key ? "bg-slate-900 text-white" : "border bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {tab.label}
            <span
              className={`rounded-full px-1.5 text-xs ${active === tab.key ? "bg-white/20" : "bg-slate-100"}`}
            >
              {tab.count}
            </span>
          </Link>
        ))}
      </div>

      {orgs.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-12 text-center text-slate-500">
          <Icon name="check" className="size-8 text-emerald-500" />
          {t.empty}
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">{t.colOrg}</th>
                <th className="px-4 py-3">{t.colType}</th>
                <th className="px-4 py-3">{t.colCountry}</th>
                <th className="px-4 py-3">{t.colBizNo}</th>
                <th className="px-4 py-3">{t.colOwner}</th>
                <th className="px-4 py-3">{t.colStatus}</th>
                <th className="px-4 py-3">{t.colAction}</th>
              </tr>
            </thead>
            <tbody>
              {orgs.map((org) => {
                const owner = org.members[0]?.user;
                const missing = missingOrgDocs(org.type, org.documents);
                return (
                  <Fragment key={org.id}>
                  <tr className="border-t align-top transition hover:bg-slate-50/60">
                    <td className="px-4 py-4">
                      <div className="font-medium">{org.nameKo}</div>
                      <div className="text-xs text-slate-500">{[org.nameVi, org.nameEn].filter(Boolean).join(" / ")}</div>
                    </td>
                    <td className="px-4 py-4">{dict.roles[org.type].label}</td>
                    <td className="px-4 py-4">
                      {dict.countries[org.country as "KR" | "VN"] ?? org.country} / {org.region}
                    </td>
                    <td className="px-4 py-4 font-mono text-xs">
                      {org.bizRegNo}
                      {org.agencyLicenseNo && <div>{org.agencyLicenseNo}</div>}
                    </td>
                    <td className="px-4 py-4 text-xs">
                      {owner?.name}
                      <div className="text-slate-500">{owner?.email}</div>
                    </td>
                    <td className="px-4 py-4">
                      <StatusBadge status={org.verifyStatus} label={dict.dashboard.status[org.verifyStatus]} />
                      {org.reviewNote && <div className="mt-1 text-xs text-slate-500">{org.reviewNote}</div>}
                    </td>
                    <td className="px-4 py-4">
                      {org.verifyStatus === "PENDING" ? (
                        <ReviewForm orgId={org.id} seen={seenNames(org)} lang={lang} t={t} />
                      ) : (
                        <span className="text-xs text-slate-500">
                          {t.reviewedAt}: {org.reviewedAt?.toISOString().slice(0, 10)}
                        </span>
                      )}
                    </td>
                  </tr>
                  {org.pendingNameAt && (
                    <tr>
                      <td colSpan={7} className="px-4 pb-4">
                        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
                          <p className="font-medium text-amber-900">{dict.orgProfile.nameRequest}</p>
                          <p className="break-words">
                            {dict.orgProfile.nameVi}: {org.nameVi ?? "—"} → <strong>{org.pendingNameVi ?? "—"}</strong>
                          </p>
                          <p className="break-words">
                            {dict.orgProfile.nameEn}: {org.nameEn ?? "—"} → <strong>{org.pendingNameEn ?? "—"}</strong>
                          </p>
                          <form action={decideOrgName} className="flex flex-wrap gap-2">
                            <input type="hidden" name="id" value={org.id} />
                            <input type="hidden" name="at" value={org.pendingNameAt.toISOString()} />
                            <input name="note" maxLength={500} placeholder={dict.orgProfile.nameNotePh} aria-label={dict.orgProfile.nameNotePh} className="h-9 min-w-56 rounded-lg border bg-white px-3 text-xs" />
                            <button name="decision" value="APPROVE" className="h-9 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700">
                              {t.approve}
                            </button>
                            <button name="decision" value="REJECT" className="h-9 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-600 hover:bg-red-50">
                              {t.reject}
                            </button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  )}
                  {(org.documents.length > 0 || org.verifyStatus === "PENDING") && (
                    <tr>
                      <td colSpan={7} className="px-4 pb-5">
                        <details open={org.documents.some((d) => d.status === "PENDING")}>
                          <summary className="cursor-pointer text-xs font-medium text-slate-600">
                            {dict.orgDocs.title} ({org.documents.length})
                            {missing.length > 0 && (
                              <span className="ml-2 text-amber-700">
                                {dict.orgDocs.missing}: {missing.map((k) => dict.orgDocs.kinds[k]).join(", ")}
                              </span>
                            )}
                          </summary>
                          <div className="mt-2">
                            <OrgDocList docs={org.documents} dict={dict} lang={lang} mode="ADMIN" />
                          </div>
                        </details>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
