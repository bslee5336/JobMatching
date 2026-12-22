import { followUpWhere } from "@/lib/orgReview";
import { policy } from "@/lib/rules";
import { recentErrorCount } from "@/lib/ops";
import Link from "next/link";
import { UpcomingMeetings } from "@/components/UpcomingMeetings";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { effectivePlan } from "@/lib/domain/billing";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/guards";
import type { CurrentUser } from "@/lib/auth/session";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { Guide } from "@/components/Guide";
import { candidateGuide, orgGuide } from "@/lib/domain/guide";
import { missingOrgDocs } from "@/lib/domain/orgDocs";
import { hasAiConsent } from "@/lib/matching/engine";
import { StatusBadge } from "@/components/StatusBadge";
import { completenessOf, getCandidateProfile, toCandidateFacts } from "@/lib/candidate";
import { allGradJobs } from "@/lib/opportunities";
import { evaluateJob } from "@/lib/domain/eligibility";
import { normalizeVisa } from "@/lib/domain/catalog";
import { fill } from "@/lib/format";
import { oppKindOf } from "@/lib/org-opportunities";
import { Card, Icon, btn, type IconName } from "@/components/ui";

export default async function DashboardPage({ params }: PageProps<"/[lang]/dashboard">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-6">
      <div className="h-24 rounded-2xl bg-slate-200/70" />
      <div className="grid gap-5 md:grid-cols-2">
        <div className="h-48 rounded-2xl bg-slate-200/70" />
        <div className="h-48 rounded-2xl bg-slate-200/70" />
      </div>
    </div>
  );
}

async function Dashboard({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await requireUser(lang);
  const t = dict.dashboard;
  const x = dict.dashboardExtra;

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-brand-700 to-brand-900 p-6 text-white sm:p-8">
        <div className="bg-grid absolute inset-0 opacity-50" />
        <div className="relative flex items-center gap-4">
          <span className="grid size-14 place-items-center rounded-2xl bg-white/15 text-2xl font-bold">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-200">{x.roleLabel[user.role]}</span>
            <h1 className="text-2xl font-bold">{t.welcome.replace("{name}", user.name)}</h1>
          </div>
          <Link href={`/${lang}/account`} className={`${btn.base} ml-auto h-9 max-sm:hidden bg-white/15 px-3 text-sm text-white hover:bg-white/25`}>
            {dict.account.title}
          </Link>
        </div>
      </div>

      {user.role === "CANDIDATE" && <CandidateHome user={user} lang={lang} dict={dict} />}
      {user.role === "ORG_MEMBER" && <OrgHome user={user} lang={lang} dict={dict} />}
      {user.role === "ADMIN" && <AdminHome lang={lang} dict={dict} />}
    </div>
  );
}

async function CandidateHome({ user, lang, dict }: { user: CurrentUser; lang: Locale; dict: Dictionary }) {
  const t = dict.dashboard;
  const x = dict.dashboardExtra;
  const d = dict.dash;
  const profile = await getCandidateProfile(user.id);
  const { score, missing } = profile ? completenessOf(profile) : { score: 0, missing: [] };
  const [apps, engs] = profile
    ? await Promise.all([
        db.application.count({ where: { candidateId: profile.id } }),
        db.agencyEngagement.count({ where: { candidateId: profile.id } }),
      ])
    : [0, 0];
  // 첫 이용 안내 (닫지 않았을 때만 계산)
  const hidden = (await db.user.findUnique({ where: { id: user.id }, select: { guideHiddenAt: true } }))?.guideHiddenAt;
  const guide =
    profile && !hidden
      ? candidateGuide({
          completeness: score,
          hasScore: profile.languageScores.length > 0,
          aiConsent: await hasAiConsent(user.id),
          hasMatches: (await db.match.count({ where: { candidateId: profile.id, direction: "TO_CANDIDATE" } })) > 0,
          applied: apps + engs > 0,
        })
      : null;
  // 국내 대학 졸업(예정)자 또는 D-2·D-10 보유자: 졸업생 취업 연결 (F4/F5 → F1)
  const facts = profile ? toCandidateFacts(profile, user.locale) : null;
  const gradPath = !!facts && (facts.krGraduate || ["D-2", "D-10"].includes(normalizeVisa(facts.currentVisa)));
  const gradJobs = gradPath && facts ? (await allGradJobs()).filter((j) => evaluateJob(facts, j, policy()).status !== "INELIGIBLE").length : 0;
  const steps: { icon: IconName; label: string; href: string; done: boolean }[] = [
    { icon: "user", label: d.goProfile, href: `/${lang}/profile`, done: score >= 80 },
    { icon: "sparkles", label: d.goBrowse, href: `/${lang}/opportunities`, done: apps + engs > 0 },
    { icon: "clipboard", label: d.goApps, href: `/${lang}/my/applications`, done: false },
  ];

  return (
    <div className="space-y-5">
    {guide && <Guide steps={guide} lang={lang} dict={dict} />}
    <UpcomingMeetings where={{ candidateUserId: user.id }} lang={lang} dict={dict} />
    {gradPath && (
      <Card className="flex flex-wrap items-center justify-between gap-4 border-violet-100 bg-gradient-to-r from-violet-50 to-white p-6">
        <div className="max-w-xl">
          <p className="font-semibold text-violet-900">{dict.grad.dashTitle}</p>
          <p className="mt-1 text-sm text-slate-600">{fill(dict.grad.dashHelp, { n: gradJobs })}</p>
        </div>
        <Link href={`/${lang}/opportunities?tab=jobs&visa=grad`} className={`${btn.base} ${btn.primary} ${btn.md}`}>
          {dict.grad.dashCta}
          <Icon name="arrow" className="size-4" />
        </Link>
      </Card>
    )}
    <div className="grid gap-5 md:grid-cols-[1fr_1.4fr]">
      <Card className="p-6">
        <h2 className="font-semibold">{t.candidateTitle}</h2>
        <p className="mt-4 text-sm text-slate-500">{x.completeness}</p>
        <div className="mt-2 flex items-end gap-2">
          <span className="text-4xl font-extrabold text-brand-700">{score}%</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(score, 3)}%` }} />
        </div>
        {missing.length > 0 && (
          <p className="mt-4 text-sm leading-relaxed text-slate-600">
            {dict.profile.missingTitle}: {missing.map((m) => dict.profile.missing[m]).join(", ")}
          </p>
        )}
      </Card>

      <Card className="p-6">
        <h2 className="font-semibold">{d.candidateSteps}</h2>
        <ol className="mt-4 space-y-3">
          {steps.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className="flex items-center gap-4 rounded-xl border p-4 transition-colors hover:border-brand-200 hover:bg-brand-50/40">
                <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${s.done ? "bg-emerald-50 text-emerald-600" : "bg-brand-50 text-brand-700"}`}>
                  <Icon name={s.done ? "check" : s.icon} />
                </span>
                <span className="flex-1 font-medium">{s.label}</span>
                <Icon name="arrow" className="size-4 text-slate-400" />
              </Link>
            </li>
          ))}
        </ol>
      </Card>
    </div>
    </div>
  );
}

async function OrgHome({ user, lang, dict }: { user: CurrentUser; lang: Locale; dict: Dictionary }) {
  const t = dict.dashboard;
  const x = dict.dashboardExtra;
  const memberships = await db.orgMember.findMany({ where: { userId: user.id }, include: { org: true } });

  if (memberships.length === 0) return <Card className="p-6 text-sm text-slate-600">{t.noOrg}</Card>;

  // 첫 이용 안내는 대표에게만 (서류·프로필·초대는 대표만 할 수 있다)
  const first = memberships[0];
  const hidden = (await db.user.findUnique({ where: { id: user.id }, select: { guideHiddenAt: true } }))?.guideHiddenAt;
  const guide = first.role === "OWNER" && !hidden && first.org.verifyStatus !== "SUSPENDED" ? await loadOrgGuide(first.org) : null;

  return (
    <div className="space-y-5">
      {guide && <Guide steps={guide} lang={lang} dict={dict} />}
      {memberships.map(({ org }) => {
        const stage = org.verifyStatus === "VERIFIED" ? 3 : 2;
        const rejected = org.verifyStatus === "REJECTED";
        return (
          <Card key={org.id} className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <span className="grid size-12 place-items-center rounded-xl bg-slate-100 text-slate-600">
                  <Icon name={org.type === "UNIVERSITY" ? "graduation" : org.type === "COMPANY" ? "building" : org.type === "LABOR_AGENT" ? "plane" : "users"} />
                </span>
                <div>
                  <p className="text-lg font-semibold">{org.nameKo}</p>
                  <p className="text-sm text-slate-500">
                    {dict.roles[org.type].label} · {dict.countries[org.country as "KR" | "VN"] ?? org.country} {org.region}
                  </p>
                </div>
              </div>
              <StatusBadge status={org.verifyStatus} label={t.status[org.verifyStatus]} />
            </div>
            {org.verifyStatus === "SUSPENDED" && (
              <p role="alert" className="mt-4 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white">
                {dict.sanction.orgSuspended}
                {org.suspendReason && <span className="mt-1 block text-slate-300">{org.suspendReason}</span>}
              </p>
            )}

            <ol className="mt-6 grid grid-cols-3 gap-2">
              {x.timeline.map((label, i) => {
                const done = i + 1 < stage || (i + 1 === stage && org.verifyStatus === "VERIFIED");
                const current = i + 1 === stage && !done;
                return (
                  <li key={label} className="space-y-2">
                    <div
                      className={`h-1.5 rounded-full ${
                        done ? "bg-emerald-500" : current ? (rejected ? "bg-red-400" : "bg-amber-400") : "bg-slate-200"
                      }`}
                    />
                    <p className={`text-xs font-medium ${done || current ? "text-slate-800" : "text-slate-400"}`}>{label}</p>
                  </li>
                );
              })}
            </ol>

            <p
              className={`mt-5 rounded-xl px-4 py-3 text-sm ${
                rejected ? "bg-red-50 text-red-800" : org.verifyStatus === "VERIFIED" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"
              }`}
            >
              {org.verifyStatus === "PENDING" && t.pendingNote}
              {org.verifyStatus === "VERIFIED" && t.verifiedNote}
              {rejected && `${t.rejectedNote}: ${org.reviewNote ?? "-"}`}
            </p>
            {(org.verifyStatus === "PENDING" || rejected) && (
              <Link href={`/${lang}/org/verify`} className={`${btn.base} ${btn.primary} ${btn.md} mt-3`}>
                {dict.orgDocs.cta}
              </Link>
            )}
            <OrgQuickLinks orgId={org.id} orgType={org.type} lang={lang} dict={dict} />
            <div className="mt-4">
              <UpcomingMeetings where={{ orgId: org.id }} lang={lang} dict={dict} />
            </div>
            <OrgExtraLinks org={org} lang={lang} dict={dict} />
          </Card>
        );
      })}
    </div>
  );
}

async function loadOrgGuide(org: { id: string; type: string; verifyStatus: string; description: string | null }) {
  const mine = { where: { orgId: org.id } };
  const open = { where: { orgId: org.id, status: "OPEN" } };
  const [docs, members, ...n] = await Promise.all([
    db.orgDocument.findMany({ where: { orgId: org.id }, select: { kind: true, status: true } }),
    db.orgMember.count(mine),
    db.jobPosting.count(mine), db.agencyService.count(mine), db.universityProgram.count(mine),
    db.jobPosting.count(open), db.agencyService.count(open), db.universityProgram.count(open),
  ]);
  return orgGuide({ type: org.type, missingDocs: missingOrgDocs(org.type, docs).length > 0, verified: org.verifyStatus === "VERIFIED", hasProfile: !!org.description, postings: n[0] + n[1] + n[2], published: n[3] + n[4] + n[5], members });
}

async function AdminHome({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const [pending, docsPending, errors24h, reportsOpen, modOpen, escalated, policyV, guardians, resets, orgDocs, leadsNew, emailQueue, inquiries, feedbackNew] = await Promise.all([
    db.organization.count({ where: { verifyStatus: "PENDING" } }),
    db.candidateDocument.count({ where: { status: "PENDING" } }),
    recentErrorCount(),
    db.report.count({ where: { status: "OPEN" } }),
    db.moderationReview.count({ where: { status: "OPEN" } }),
    db.chatConversation.count({ where: { escalated: true, reviewedAt: null } }),
    db.rulePolicy.findFirst({ where: { active: true }, select: { version: true } }),
    db.guardianConsent.count({ where: { status: "PENDING" } }),
    db.passwordReset.count({ where: { via: "ADMIN", usedAt: null, tokenHash: null, expiresAt: { gt: new Date() } } }),
    db.organization.count({ where: followUpWhere }),
    db.externalLead.count({ where: { status: "NEW", kind: { in: ["JOB", "NEWS"] } } }),
    db.emailChange.count({ where: { via: "ADMIN", doneAt: null, expiresAt: { gt: new Date() } } }),
    db.inquiry.count({ where: { status: "NEW" } }),
    db.feedback.count({ where: { status: "NEW" } }),
  ]);
  return (
    <div className="space-y-4">
    <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
      <div className="flex items-center gap-4">
        <span className="grid size-12 place-items-center rounded-xl bg-amber-50 text-amber-600">
          <Icon name="shield" />
        </span>
        <div>
          <p className="text-sm text-slate-500">{dict.dashboardExtra.statsPending}</p>
          <p className="text-3xl font-extrabold">{pending}</p>
        </div>
      </div>
      <Link href={`/${lang}/admin/orgs`} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {dict.dashboard.adminLink}
        <Icon name="arrow" className="size-4" />
      </Link>
    </Card>
    <Card className="grid gap-3 p-4 sm:grid-cols-2">
      <QuickLink href={`/${lang}/admin/launch`} label={dict.launch.title} stat={dict.launch.dashStat} value="→" icon="check" />
      <QuickLink href={`/${lang}/admin/inquiries`} label={dict.inquiries.title} stat={dict.inquiries.status.NEW} value={inquiries} icon="mail" />
      <QuickLink href={`/${lang}/admin/feedback`} label={dict.feedback.adminTitle} stat={dict.feedback.status.NEW} value={feedbackNew} icon="chat" />
      <QuickLink href={`/${lang}/admin/documents`} label={dict.nav.documents} stat={dict.docsAdmin.pending} value={docsPending} icon="clipboard" />
      <QuickLink href={`/${lang}/admin/system`} label={dict.nav.system} stat={dict.system.errors24h} value={errors24h} icon="chart" />
      <QuickLink href={`/${lang}/admin/reports`} label={dict.nav.reports} stat={dict.reportsAdmin.open} value={reportsOpen} icon="shield" />
      <QuickLink href={`/${lang}/admin/moderation`} label={dict.nav.moderation} stat={dict.moderation.queue} value={modOpen} icon="clipboard" />
      <QuickLink href={`/${lang}/admin/ai`} label={dict.nav.aiAdmin} stat={dict.aiAdmin.escalated} value={escalated} icon="sparkles" />
      <QuickLink href={`/${lang}/admin/guardians`} label={dict.nav.guardians} stat={dict.guardian.adminPending} value={guardians} icon="users" />
      <QuickLink href={`/${lang}/admin/accounts`} label={dict.nav.accounts} stat={dict.account.waiting} value={resets + emailQueue} icon="user" />
      <QuickLink href={`/${lang}/admin/orgs?status=DOCS`} label={dict.orgDocs.adminTab} stat={dict.docsAdmin.pending} value={orgDocs} icon="building" />
      <QuickLink href={`/${lang}/admin/leads`} label={dict.nav.leads} stat={dict.leads.statuses.NEW} value={leadsNew} icon="inbox" />
      <QuickLink href={`/${lang}/admin/rules`} label={dict.nav.rules} stat={dict.rulesAdmin.current} value={`v${policyV?.version ?? 0}`} icon="check" />
    </Card>
    </div>
  );
}

function QuickLink({ href, label, stat, value, icon }: { href: string; label: string; stat: string; value: ReactNode; icon: IconName }) {
  return (
    <Link href={href} className="flex items-center gap-4 rounded-xl border p-4 transition-colors hover:border-brand-200 hover:bg-brand-50/40">
      <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
        <Icon name={icon} />
      </span>
      <span className="flex-1">
        <span className="block font-medium">{label}</span>
        <span className="text-xs text-slate-500">
          {stat} <strong className="text-slate-900">{value}</strong>
        </span>
      </span>
      <Icon name="arrow" className="size-4 text-slate-400" />
    </Link>
  );
}

/** 요금제 카드 + 유형별 추가 메뉴 (송출기관: 근로자, 대학: Pathway) */
async function OrgExtraLinks({ org, lang, dict }: { org: { id: string; type: string; verifyStatus: string; plan: string; planUntil: Date | null }; lang: Locale; dict: Dictionary }) {
  const d = dict.dash;
  const plan = effectivePlan(org);
  const [workers, pathways, docs, invites] = await Promise.all([
    org.type === "LABOR_AGENT" ? db.consent.count({ where: { kind: `LABOR_DELEGATION:${org.id}`, revokedAt: null } }) : 0,
    org.type === "UNIVERSITY" ? db.pathway.count({ where: { orgId: org.id, status: "OPEN" } }) : 0,
    db.orgDocument.count({ where: { orgId: org.id, status: { not: "REJECTED" } } }),
    db.invitation.count({ where: { orgId: org.id, status: "PENDING", expiresAt: { gt: new Date() } } }),
  ]);
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {org.type === "LABOR_AGENT" && <QuickLink href={`/${lang}/org/workers`} label={d.goWorkers} stat={d.workerCount} value={workers} icon="plane" />}
      {org.type === "UNIVERSITY" && <QuickLink href={`/${lang}/org/pathways`} label={d.goPathways} stat={d.orgOpenCount} value={pathways} icon="graduation" />}
      <QuickLink href={`/${lang}/org/profile`} label={dict.orgProfile.title} stat={dict.orgProfile.publicState} value={org.verifyStatus === "VERIFIED" ? dict.account.on : dict.account.off} icon="globe" />
      <QuickLink href={`/${lang}/org/verify`} label={dict.orgDocs.title} stat={dict.orgDocs.uploadedCount} value={docs} icon="shield" />
      {(org.type === "COMPANY" || org.type === "UNIVERSITY") && <QuickLink href={`/${lang}/org/candidates`} label={dict.nav.candidates} stat={dict.hiring.pendingInvites} value={invites} icon="users" />}
      <QuickLink href={`/${lang}/org/billing`} label={d.goBilling} stat={d.currentPlan} value={dict.billing.plans[plan].name} icon="chart" />
    </div>
  );
}

async function OrgQuickLinks({ orgId, orgType, lang, dict }: { orgId: string; orgType: string; lang: Locale; dict: Dictionary }) {
  const kind = oppKindOf(orgType);
  if (!kind) return null;
  const d = dict.dash;
  const [open, fresh] =
    kind === "AGENCY_SERVICE"
      ? await Promise.all([
          db.agencyService.count({ where: { orgId, status: "OPEN" } }),
          db.agencyEngagement.count({ where: { agencyOrgId: orgId, status: "REQUESTED" } }),
        ])
      : await Promise.all([
          kind === "JOB" ? db.jobPosting.count({ where: { orgId, status: "OPEN" } }) : db.universityProgram.count({ where: { orgId, status: "OPEN" } }),
          db.application.count({ where: { orgId, status: "SUBMITTED" } }),
        ]);
  const links = [
    { href: `/${lang}/org/opportunities`, label: d.goOrgOpp, stat: d.orgOpenCount, value: open, icon: "clipboard" as const },
    { href: `/${lang}/org/applications`, label: d.goOrgApps, stat: d.orgApplicantCount, value: fresh, icon: "users" as const },
  ];
  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-2">
      {links.map((l) => (
        <Link key={l.href} href={l.href} className="flex items-center gap-4 rounded-xl border p-4 transition-colors hover:border-brand-200 hover:bg-brand-50/40">
          <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <Icon name={l.icon} />
          </span>
          <span className="flex-1">
            <span className="block font-medium">{l.label}</span>
            <span className="text-xs text-slate-500">
              {l.stat} <strong className="text-slate-900">{l.value}</strong>
            </span>
          </span>
          <Icon name="arrow" className="size-4 text-slate-400" />
        </Link>
      ))}
    </div>
  );
}
