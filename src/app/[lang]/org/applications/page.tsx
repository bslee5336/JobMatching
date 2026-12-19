import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth/org";
import { toCandidateFacts } from "@/lib/candidate";
import { evaluate, loadOpportunityMap, needsVisa } from "@/lib/opportunities";
import { evaluateAgencyService } from "@/lib/domain/eligibility";
import { oppKindOf } from "@/lib/org-opportunities";
import { transitionApplication, transitionEngagement } from "@/app/actions/applications";
import { APPLICATION_PIPELINE, ENGAGEMENT_PIPELINE, nextApplicationStatuses, nextEngagementStatuses } from "@/lib/domain/workflow";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { ageOf, date, fill } from "@/lib/format";
import { VerdictBadge } from "@/components/EligibilityPanel";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill, statusTone } from "@/components/Pill";
import { Pipeline } from "@/components/Pipeline";
import { Card, Icon, btn } from "@/components/ui";

type SP = Record<string, string | string[] | undefined>;

const CONTACT_FROM_APP = ["INTERVIEW", "OFFERED", "ACCEPTED", "VISA_PROCESSING", "COMPLETED"];
const CONTACT_FROM_ENG = ["ACCEPTED", "CONSULTING", "CONTRACTED", "IN_PROGRESS", "COMPLETED"];

const candidateInclude = {
  user: { select: { name: true, email: true, locale: true } },
  jobPreference: true,
  studyPreference: true,
  languageScores: { orderBy: { takenAt: "desc" as const } },
};

export default async function OrgApplicationsPage({ params, searchParams }: PageProps<"/[lang]/org/applications">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.orgApps.title} subtitle={dict.orgApps.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <OrgApplications lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Candidate = Awaited<ReturnType<typeof db.candidateProfile.findUniqueOrThrow<{ where: { id: string }; include: typeof candidateInclude }>>>;

function ApplicantSummary({ c, dict, showContact, hiddenNote }: { c: Candidate; dict: Dictionary; showContact: boolean; hiddenNote: string }) {
  const t = dict.orgApps;
  const e = dict.enums;
  const age = ageOf(c.birthDate);
  const best = new Map<string, number>();
  for (const s of c.languageScores) best.set(s.test, Math.max(best.get(s.test) ?? 0, s.level ?? s.score ?? 0));
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
        <span className="font-semibold text-slate-900">{c.user.name}</span>
        {age !== null && <span>{fill(t.age, { age })}</span>}
        {c.residence && <span>{c.residence}</span>}
        {c.highestEdu && <span>{e.edu[c.highestEdu as keyof typeof e.edu]}</span>}
        {c.experienceMonths !== null && <span>{fill(t.experience, { months: c.experienceMonths })}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[...best].map(([test, v]) => (
          <Pill key={test} tone="brand">
            {e.langTest[test as keyof typeof e.langTest] ?? test} {v}
          </Pill>
        ))}
        {c.goals.map((g) => (
          <Pill key={g}>{e.goal[g as keyof typeof e.goal] ?? g}</Pill>
        ))}
      </div>
      {c.summary && (
        <p className="leading-relaxed text-slate-700" lang={c.summaryLang ?? undefined}>
          {c.summary}
        </p>
      )}
      <p className="flex items-center gap-2 text-xs text-slate-500">
        <Icon name="user" className="size-4" />
        {showContact ? (
          <span className="text-slate-800">
            {c.user.email}
            {c.phone ? ` · ${c.phone}` : ""}
          </span>
        ) : (
          hiddenNote
        )}
      </p>
    </div>
  );
}

function MoveButtons({
  action,
  id,
  options,
  labels,
  dangerous,
  dangerLabel,
}: {
  action: (fd: FormData) => Promise<void>;
  id: string;
  options: string[];
  labels: Record<string, string>;
  dangerous: string;
  dangerLabel: string;
}) {
  if (options.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((to) => (
        <form key={to} action={action}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="to" value={to} />
          <button
            className={`${btn.base} h-8 px-3 text-xs ${to === dangerous ? "border border-red-200 bg-white text-red-600 hover:bg-red-50" : btn.primary}`}
          >
            {to === dangerous ? dangerLabel : `→ ${labels[to] ?? to}`}
          </button>
        </form>
      ))}
    </div>
  );
}

async function OrgApplications({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<SP> }) {
  const { org } = await requireOrg(lang);
  const sp = await searchParams;
  const oppFilter = typeof sp.opp === "string" ? sp.opp : undefined;
  const t = dict.orgApps;
  const e = dict.enums;
  const kind = oppKindOf(org.type);
  if (!kind) return <EmptyState>{dict.orgOpp.unsupported}</EmptyState>;

  if (kind === "AGENCY_SERVICE") {
    const rows = await db.agencyEngagement.findMany({
      where: { agencyOrgId: org.id, ...(oppFilter ? { serviceId: oppFilter } : {}) },
      orderBy: { createdAt: "desc" },
      include: { service: true, candidate: { include: candidateInclude } },
    });
    if (rows.length === 0) return <EmptyState>{t.empty}</EmptyState>;
    return (
      <div className="space-y-4">
        {oppFilter && <ClearFilter lang={lang} label={t.filterAll} />}
        {rows.map((g) => {
          const verdict = evaluateAgencyService(toCandidateFacts(g.candidate, g.candidate.user.locale), g.service);
          return (
            <Card key={g.id} className="space-y-4 p-5">
              <Head title={g.service.title} label={t.for} status={e.engStatus[g.status as keyof typeof e.engStatus]} raw={g.status} date={date(g.createdAt, lang)} verdict={<VerdictBadge status={verdict.status} dict={dict} />} />
              <Pipeline steps={ENGAGEMENT_PIPELINE} current={g.status} labels={e.engStatus} />
              <ApplicantSummary c={g.candidate} dict={dict} showContact={CONTACT_FROM_ENG.includes(g.status)} hiddenNote={t.contactHiddenEng} />
              {g.message && <Message label={t.message} text={g.message} />}
              <MoveButtons action={transitionEngagement} id={g.id} options={nextEngagementStatuses(g.status, "ORG")} labels={e.engStatus} dangerous="DECLINED" dangerLabel={t.decline} />
            </Card>
          );
        })}
      </div>
    );
  }

  const apps = await db.application.findMany({
    where: { orgId: org.id, oppType: kind, ...(oppFilter ? { oppId: oppFilter } : {}) },
    orderBy: { createdAt: "desc" },
    include: { candidate: { include: candidateInclude } },
  });
  if (apps.length === 0) return <EmptyState>{t.empty}</EmptyState>;
  const opps = await loadOpportunityMap(apps);

  return (
    <div className="space-y-4">
      {oppFilter && <ClearFilter lang={lang} label={t.filterAll} />}
      {apps.map((a) => {
        const opp = opps.get(a.oppId) ?? null;
        const visa = opp ? needsVisa(opp) : kind === "UNIV_PROGRAM";
        const verdict = opp ? evaluate(toCandidateFacts(a.candidate, a.candidate.user.locale), opp) : null;
        return (
          <Card key={a.id} className="space-y-4 p-5">
            <Head
              title={opp?.data.title ?? "—"}
              label={t.for}
              status={e.appStatus[a.status as keyof typeof e.appStatus]}
              raw={a.status}
              date={date(a.submittedAt ?? a.createdAt, lang)}
              verdict={verdict && <VerdictBadge status={verdict.status} dict={dict} />}
            />
            <Pipeline steps={APPLICATION_PIPELINE(visa)} current={a.status} labels={e.appStatus} />
            <ApplicantSummary c={a.candidate} dict={dict} showContact={CONTACT_FROM_APP.includes(a.status)} hiddenNote={t.contactHidden} />
            {a.message && <Message label={t.message} text={a.message} />}
            <MoveButtons action={transitionApplication} id={a.id} options={nextApplicationStatuses(a.status, "ORG", visa)} labels={e.appStatus} dangerous="REJECTED" dangerLabel={t.reject} />
          </Card>
        );
      })}
    </div>
  );
}

function Head({ title, label, status, raw, date, verdict }: { title: string; label: string; status: string; raw: string; date: string; verdict: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs text-slate-500">
          {label} · {date}
        </p>
        <p className="mt-1 font-semibold">{title}</p>
      </div>
      <div className="flex items-center gap-2">
        {verdict}
        <Pill tone={statusTone(raw)}>{status ?? raw}</Pill>
      </div>
    </div>
  );
}

function Message({ label, text }: { label: string; text: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 text-sm">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 leading-relaxed whitespace-pre-line text-slate-700">{text}</p>
    </div>
  );
}

function ClearFilter({ lang, label }: { lang: Locale; label: string }) {
  return (
    <Link href={`/${lang}/org/applications`} className="inline-flex items-center gap-1 text-sm text-brand-700 hover:underline">
      <Icon name="x" className="size-3.5" />
      {label}
    </Link>
  );
}
