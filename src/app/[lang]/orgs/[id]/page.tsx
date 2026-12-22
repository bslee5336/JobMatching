import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { listOrgPublicOpportunities, orgName } from "@/lib/opportunities";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { pageMeta } from "@/lib/site";
import { AgencyTrust } from "@/components/AgencyTrust";
import { OpportunityCard } from "@/components/OpportunityCards";
import { OrgLogo } from "@/components/OrgLogo";
import { EmptyState, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { ReportButton } from "@/components/ReportButton";
import { Card, Icon } from "@/components/ui";

// 기관 공개 프로필: 인증된 기관만. 사업자번호·담당자·이메일은 보여 주지 않는다
const publicOrg = cache((id: string) =>
  db.organization.findFirst({
    where: { id, verifyStatus: "VERIFIED" },
    select: { id: true, type: true, nameKo: true, nameVi: true, nameEn: true, country: true, region: true, website: true, description: true, descLang: true, logoFile: true, ieqasCertified: true },
  }),
);

export async function generateMetadata({ params }: PageProps<"/[lang]/orgs/[id]">): Promise<Metadata> {
  const { lang, id } = await params;
  if (!isLocale(lang)) return {};
  const [dict, org] = await Promise.all([getDictionary(lang), publicOrg(id)]);
  if (!org) return { robots: { index: false } };
  const name = orgName(org, lang);
  return pageMeta(lang, `/orgs/${id}`, name, org.description ?? fill(dict.orgProfile.metaDesc, { name, type: dict.roles[org.type].label, region: org.region }));
}

export default function OrgPublicPage({ params }: PageProps<"/[lang]/orgs/[id]">) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <Profile params={params} />
      </Suspense>
    </div>
  );
}

async function Profile({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang, id } = await params;
  if (!isLocale(lang)) notFound();
  await connection();
  const org = await publicOrg(id);
  if (!org) notFound();
  const [dict, opps, user] = await Promise.all([getDictionary(lang), listOrgPublicOpportunities(id), getCurrentUser()]);
  const t = dict.orgProfile;
  const name = orgName(org, lang);
  return (
    <div className="space-y-6">
      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-start gap-5">
          <OrgLogo org={org} size="size-20" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap gap-2">
              <Pill tone="brand">{dict.roles[org.type].label}</Pill>
              <Pill tone="emerald">
                <Icon name="shield" className="size-3.5" />
                {dict.opp.verified}
              </Pill>
              {org.type === "UNIVERSITY" && org.ieqasCertified && <Pill tone="violet">IEQAS</Pill>}
            </div>
            <h1 className="text-2xl font-bold tracking-tight break-words text-slate-900 sm:text-3xl">{name}</h1>
            {name !== org.nameKo && <p className="text-sm text-slate-500">{org.nameKo}</p>}
            <p className="text-sm text-slate-600">
              {dict.countries[org.country as "KR" | "VN"] ?? org.country} · {org.region}
            </p>
            {org.website && (
              <a href={org.website} target="_blank" rel="noopener noreferrer nofollow ugc" className="inline-block text-sm font-medium break-all text-brand-700 hover:underline">
                {new URL(org.website).host}
              </a>
            )}
          </div>
        </div>
        {org.description && (
          <p className="mt-6 text-sm leading-7 whitespace-pre-line text-slate-700" lang={org.descLang ?? undefined}>
            {org.description}
          </p>
        )}
      </Card>
      {org.type === "STUDY_AGENCY" && <AgencyTrust agencyOrgId={org.id} lang={lang} dict={dict} />}
      <section className="space-y-3">
        <h2 className="font-semibold">{fill(t.openings, { n: opps.length })}</h2>
        {opps.length === 0 ? (
          <EmptyState>{t.noOpenings}</EmptyState>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {opps.map((o) => (
              <OpportunityCard key={o.data.id} opp={o} dict={dict} lang={lang} />
            ))}
          </div>
        )}
      </section>
      {user && user.role !== "ADMIN" && <ReportButton targetType="ORG" targetId={org.id} dict={dict} />}
    </div>
  );
}
