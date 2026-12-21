import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth/org";
import { getCandidateProfile, toCandidateFacts } from "@/lib/candidate";
import { activePartnerUniversities, delegableEngagementWhere, delegationKind, proxyVerdict } from "@/lib/linkage";
import { withdrawProxyApplication } from "@/app/actions/linkage";
import { orgName } from "@/lib/opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill, statusTone } from "@/components/Pill";
import { ProxyApplyForm } from "@/components/LinkageForms";
import { Alert } from "@/components/form";
import { Card, Icon, btn } from "@/components/ui";

// 유학원: 상담 중인 학생, 위임 여부, 대행 지원 (SA-05, AI-12)
export default async function StudentsPage({ params }: PageProps<"/[lang]/org/students">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.students.title} subtitle={dict.students.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Students lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Students({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { org } = await requireOrg(lang);
  const t = dict.students;
  const e = dict.enums;
  if (org.type !== "STUDY_AGENCY") return <EmptyState>{t.unsupported}</EmptyState>;
  if (org.verifyStatus !== "VERIFIED") return <Alert tone="info">{dict.partners.notVerified}</Alert>;

  const [engs, partners, programs] = await Promise.all([
    db.agencyEngagement.findMany({
      where: delegableEngagementWhere(org.id),
      orderBy: { updatedAt: "desc" },
      include: { service: { select: { title: true } }, candidate: { select: { id: true, userId: true, user: { select: { name: true, locale: true } } } } },
    }),
    activePartnerUniversities(org.id),
    db.universityProgram.findMany({ where: { status: "OPEN", acceptsAgencyApplications: true, org: { verifyStatus: "VERIFIED" } }, include: { org: { select: { nameKo: true, nameVi: true, nameEn: true } } }, orderBy: { intake: "asc" } }),
  ]);

  if (engs.length === 0) return <EmptyState>{t.empty}</EmptyState>;
  const delegated = new Set(
    (await db.consent.findMany({ where: { userId: { in: engs.map((g) => g.candidate.userId) }, kind: delegationKind(org.id), revokedAt: null }, select: { userId: true } })).map((c) => c.userId),
  );
  const proxyApps = await db.application.findMany({ where: { submittedByAgencyId: org.id }, orderBy: { updatedAt: "desc" }, include: { offer: { select: { status: true } } } });
  const programById = new Map(programs.map((p) => [p.id, p]));
  const extraIds = proxyApps.map((a) => a.oppId).filter((id) => !programById.has(id));
  for (const p of await db.universityProgram.findMany({ where: { id: { in: extraIds } }, include: { org: { select: { nameKo: true, nameVi: true, nameEn: true } } } })) programById.set(p.id, p);

  return (
    <div className="space-y-4">
      {partners.size === 0 && (
        <Alert tone="info">
          {t.noPartners}{" "}
          <Link href={`/${lang}/org/partners`} className="font-medium underline">
            {dict.nav.partners}
          </Link>
        </Alert>
      )}
      {engs.map((g) => {
        const isDelegated = delegated.has(g.candidate.userId);
        const mine = proxyApps.filter((a) => a.candidateId === g.candidate.id);
        return (
          <Card key={g.id} className="space-y-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-900">{g.candidate.user.name}</p>
                <p className="text-xs text-slate-500">
                  {g.service.title} · {e.engStatus[g.status as keyof typeof e.engStatus]}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Pill tone={isDelegated ? "emerald" : "slate"}>{isDelegated ? t.delegated : t.notDelegated}</Pill>
                <Link href={`/${lang}/org/students/${g.candidate.id}`} className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>
                  <Icon name="sparkles" className="size-3.5 text-violet-600" />
                  {dict.studyPath.open}
                </Link>
                <Link href={`/${lang}/messages/eng/${g.id}`} className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>
                  <Icon name="chat" className="size-3.5" />
                  {dict.messages.open}
                </Link>
              </div>
            </div>

            {mine.length > 0 && (
              <ul className="divide-y rounded-xl border border-slate-100 text-sm">
                {mine.map((a) => {
                  const p = programById.get(a.oppId);
                  return (
                    <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <span className="min-w-0">
                        <span className="font-medium">{p?.title ?? "—"}</span>
                        <span className="text-xs text-slate-500">
                          {" "}
                          · {p ? orgName(p.org, lang) : ""} · {date(a.updatedAt, lang)}
                        </span>
                      </span>
                      <span className="flex items-center gap-2">
                        {a.offer && <Pill tone="violet">{dict.linkage.offerStatus[a.offer.status as keyof typeof dict.linkage.offerStatus]}</Pill>}
                        <Pill tone={statusTone(a.status)}>{e.appStatus[a.status as keyof typeof e.appStatus] ?? a.status}</Pill>
                        {a.status === "PENDING_STUDENT" && (
                          <form action={withdrawProxyApplication}>
                            <input type="hidden" name="id" value={a.id} />
                            <button className="text-xs text-red-600 hover:underline">{t.cancelDraft}</button>
                          </form>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            {isDelegated ? <Options engagementId={g.id} userId={g.candidate.userId} locale={g.candidate.user.locale} programs={programs} partners={partners} applied={new Set(mine.filter((a) => a.status !== "WITHDRAWN").map((a) => a.oppId))} lang={lang} dict={dict} /> : <p className="text-xs text-slate-500">{t.askDelegation}</p>}
          </Card>
        );
      })}
    </div>
  );
}

async function Options({
  engagementId,
  userId,
  locale,
  programs,
  partners,
  applied,
  lang,
  dict,
}: {
  engagementId: string;
  userId: string;
  locale: string;
  programs: Awaited<ReturnType<typeof db.universityProgram.findMany<{ include: { org: { select: { nameKo: true; nameVi: true; nameEn: true } } } }>>>;
  partners: Set<string>;
  applied: Set<string>;
  lang: Locale;
  dict: Dictionary;
}) {
  const profile = await getCandidateProfile(userId);
  if (!profile) return null;
  const facts = toCandidateFacts(profile, locale);
  const options = programs
    .filter((p) => !applied.has(p.id))
    .map((p) => ({ p, v: proxyVerdict(facts, p, partners, true) }))
    .filter((x) => x.v.status !== "INELIGIBLE");
  const label = (x: (typeof options)[number]) =>
    `${orgName(x.p.org, lang)} · ${x.p.title} (${dict.enums.studyLevel[x.p.level as keyof typeof dict.enums.studyLevel] ?? x.p.level}${x.p.intake ? `, ${x.p.intake}` : ""})${x.v.status === "NEEDS_ACTION" ? ` — ${dict.students.needsInfo}` : ""}`;
  return (
    <div className="space-y-2 border-t border-slate-100 pt-4">
      <p className="text-xs font-semibold text-slate-500">{dict.students.eligiblePrograms}</p>
      <ProxyApplyForm engagementId={engagementId} programs={options.map((x) => ({ id: x.p.id, label: label(x) }))} dict={dict} />
    </div>
  );
}
