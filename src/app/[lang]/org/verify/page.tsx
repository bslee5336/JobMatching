import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { orgRole, requireOrg } from "@/lib/auth/org";
import { missingOrgDocs, requiredOrgDocs } from "@/lib/domain/orgDocs";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { OrgDocUpload, ResubmitForm } from "@/components/OrgDocForms";
import { OrgDocList } from "@/components/OrgDocList";
import { Alert, FormSection } from "@/components/form";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Icon } from "@/components/ui";

export default async function OrgVerifyPage({ params }: PageProps<"/[lang]/org/verify">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.orgDocs.title} subtitle={dict.orgDocs.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Verify lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Verify({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { user, org } = await requireOrg(lang);
  const t = dict.orgDocs;
  const [docs, role] = await Promise.all([db.orgDocument.findMany({ where: { orgId: org.id }, orderBy: { createdAt: "desc" } }), orgRole(user.id, org.id)]);
  const owner = role === "OWNER";
  const missing = missingOrgDocs(org.type, docs);
  const required = requiredOrgDocs(org.type);
  return (
    <div className="space-y-5">
      <FormSection title={org.nameKo} aside={<StatusBadge status={org.verifyStatus} label={dict.dashboard.status[org.verifyStatus]} />}>
        <p className="text-sm font-medium text-slate-700">{t.required}</p>
        <ul className="mt-2 space-y-1.5 text-sm">
          {required.map((k) => {
            const ok = !missing.includes(k);
            return (
              <li key={k} className="flex items-center gap-2">
                <Icon name={ok ? "check" : "clock"} className={`size-4 ${ok ? "text-emerald-600" : "text-amber-500"}`} />
                {t.kinds[k]}
                <span className="text-xs text-slate-500">{ok ? t.have : t.notYet}</span>
              </li>
            );
          })}
        </ul>
        {org.verifyStatus === "REJECTED" && org.reviewNote && (
          <div className="mt-4">
            <Alert tone="error">
              {dict.dashboard.rejectedNote}: {org.reviewNote}
            </Alert>
          </div>
        )}
      </FormSection>

      <FormSection title={dict.docs.title}>
        <div className="mb-5">
          <OrgDocList docs={docs} dict={dict} lang={lang} mode={owner ? "OWNER" : "MEMBER"} />
        </div>
        {owner && org.verifyStatus !== "SUSPENDED" ? <OrgDocUpload dict={dict} first={missing[0] ?? required[0]} /> : !owner && <p className="text-xs text-slate-500">{t.ownerOnly}</p>}
      </FormSection>

      {owner && org.verifyStatus === "REJECTED" && (
        <FormSection title={t.resubmitTitle}>
          <p className="mb-4 text-sm text-slate-600">{t.resubmitHelp}</p>
          <ResubmitForm dict={dict} bizRegNo={org.bizRegNo} licenseNo={org.agencyLicenseNo ?? ""} needsLicense={required.includes("LICENSE")} />
        </FormSection>
      )}
    </div>
  );
}
