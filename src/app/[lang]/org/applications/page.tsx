import { policy } from "@/lib/rules";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { orgRole, requireOrg } from "@/lib/auth/org";
import { assignCounselor } from "@/app/actions/team";
import { canSchedule } from "@/lib/domain/schedule";
import { toCandidateFacts } from "@/lib/candidate";
import { evaluate, loadOpportunityMap, needsVisa } from "@/lib/opportunities";
import { evaluateAgencyService } from "@/lib/domain/eligibility";
import { oppKindOf } from "@/lib/org-opportunities";
import { transitionApplication, transitionEngagement } from "@/app/actions/applications";
import { CONTACT_APP, CONTACT_ENG, APPLICATION_PIPELINE, APPLICATION_STATUSES, visibleToOrg, ENGAGEMENT_PIPELINE, OFFERABLE_STAGES, canMessage, nextApplicationStatuses, nextEngagementStatuses, nextOfferStatuses, offerConditionMet } from "@/lib/domain/workflow";
import { settleOffer } from "@/app/actions/linkage";
import { OfferForm } from "@/components/LinkageForms";
import { orgName } from "@/lib/opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { ageOf, date, fill } from "@/lib/format";
import { VerdictBadge } from "@/components/EligibilityPanel";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill, statusTone } from "@/components/Pill";
import { Pipeline } from "@/components/Pipeline";
import { Card, Icon, btn } from "@/components/ui";
import { DeploymentTracker } from "@/components/DeploymentTracker";
import { VideoPlayer } from "@/components/VideoPlayer";
import { InternalPanel } from "@/components/InternalPanel";
import { DocumentList } from "@/components/DocumentList";
import { isKrGraduate } from "@/lib/domain/eligibility";

type SP = Record<string, string | string[] | undefined>;


const noteInclude = { include: { author: { select: { name: true } } }, orderBy: { createdAt: "asc" as const } };

const candidateInclude = {
  user: { select: { name: true, email: true, locale: true } },
  jobPreference: true,
  studyPreference: true,
  languageScores: { orderBy: { takenAt: "desc" as const } },
  // 본인이 기관 공유를 켠 서류만 (이 화면은 공유 동의한 지원자만 보여 준다)
  documents: { where: { shareWithOrgs: true }, orderBy: { createdAt: "desc" as const } },
  transcript: true,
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

function ApplicantSummary({ c, dict, lang, showContact, hiddenNote }: { c: Candidate; dict: Dictionary; lang: Locale; showContact: boolean; hiddenNote: string }) {
  const t = dict.orgApps;
  const e = dict.enums;
  const age = ageOf(c.birthDate);
  const best = new Map<string, { v: number; ok: boolean }>();
  for (const s of c.languageScores) {
    const v = s.level ?? s.score ?? 0;
    const cur = best.get(s.test);
    if (!cur || v > cur.v || (v === cur.v && s.verified === "VERIFIED")) best.set(s.test, { v, ok: s.verified === "VERIFIED" });
  }
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
        <span className="font-semibold text-slate-900">{c.user.name}</span>
        {age !== null && <span>{fill(t.age, { age })}</span>}
        {c.residence && <span>{c.residence}</span>}
        {c.highestEdu && (
          <span>
            {e.edu[c.highestEdu as keyof typeof e.edu]}
            {c.eduVerifiedAt && <span className="ml-1 text-emerald-700">✓ {dict.docs.verifiedBadge}</span>}
          </span>
        )}
        {c.experienceMonths !== null && (
          <span>
            {fill(t.experience, { months: c.experienceMonths })}
            {c.expVerifiedAt && <span className="ml-1 text-emerald-700">✓ {dict.docs.verifiedBadge}</span>}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[...best].map(([test, b]) => (
          <Pill key={test} tone={b.ok ? "emerald" : "brand"}>
            {e.langTest[test as keyof typeof e.langTest] ?? test} {b.v}
            {b.ok ? ` ✓ ${dict.docs.verifiedBadge}` : ""}
          </Pill>
        ))}
        {c.goals.map((g) => (
          <Pill key={g}>{e.goal[g as keyof typeof e.goal] ?? g}</Pill>
        ))}
        {isKrGraduate(c.krGradLevel, c.krGradDate, new Date(), policy().krGradWindowMonths) && (
          <Pill tone="violet">
            {dict.grad.badge}
            {c.krGradUniversity ? ` · ${c.krGradUniversity}` : ""}
          </Pill>
        )}
      </div>
      {c.videoFile && (
        <details className="rounded-xl border border-slate-100 p-2">
          <summary className="cursor-pointer px-1 text-xs font-medium text-brand-700">{dict.video.watch}</summary>
          <div className="mt-2">
            <VideoPlayer candidateId={c.id} videoFile={c.videoFile} transcript={c.transcript} lang={lang} dict={dict} />
          </div>
        </details>
      )}
      {c.documents.length > 0 && (
        <details className="rounded-xl border border-slate-100 p-2">
          <summary className="cursor-pointer px-1 text-xs font-medium text-brand-700">{fill(dict.docs.viewShared, { n: c.documents.length })}</summary>
          <div className="mt-2">
            <DocumentList docs={c.documents} dict={dict} lang={lang} />
          </div>
        </details>
      )}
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
  const { user, org } = await requireOrg(lang);
  const sp = await searchParams;
  const oppFilter = typeof sp.opp === "string" ? sp.opp : undefined;
  const t = dict.orgApps;
  const e = dict.enums;
  const kind = oppKindOf(org.type);
  if (!kind) return <EmptyState>{dict.orgOpp.unsupported}</EmptyState>;

  if (kind === "AGENCY_SERVICE") {
    // SA-07: 담당 상담사 — ?mine=1 이면 내가 맡은 상담만
    const mineOnly = sp.mine === "1";
    const [rows, members, role] = await Promise.all([
      db.agencyEngagement.findMany({
        where: { agencyOrgId: org.id, ...(oppFilter ? { serviceId: oppFilter } : {}), ...(mineOnly ? { counselorId: user.id } : {}) },
        orderBy: { createdAt: "desc" },
        include: { service: true, candidate: { include: candidateInclude }, counselor: { select: { name: true } }, notes: noteInclude },
      }),
      db.orgMember.findMany({ where: { orgId: org.id }, include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } }),
      orgRole(user.id, org.id),
    ]);
    const tm = dict.team;
    const filterBar = (
      <div className="flex gap-2 text-sm">
        <Link href={`/${lang}/org/applications`} className={`rounded-full px-3 py-1 ${!mineOnly ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
          {tm.allConsults}
        </Link>
        <Link href={`/${lang}/org/applications?mine=1`} className={`rounded-full px-3 py-1 ${mineOnly ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
          {tm.mine}
        </Link>
      </div>
    );
    if (rows.length === 0)
      return (
        <div className="space-y-4">
          {filterBar}
          <EmptyState>{t.empty}</EmptyState>
        </div>
      );
    return (
      <div className="space-y-4">
        {filterBar}
        {oppFilter && <ClearFilter lang={lang} label={t.filterAll} />}
        {rows.map((g) => {
          const verdict = evaluateAgencyService(toCandidateFacts(g.candidate, g.candidate.user.locale), g.service, policy());
          return (
            <Card key={g.id} className="space-y-4 p-5">
              <Head title={g.service.title} label={t.for} status={e.engStatus[g.status as keyof typeof e.engStatus]} raw={g.status} date={date(g.createdAt, lang)} verdict={<VerdictBadge status={verdict.status} dict={dict} />} />
              <Pipeline steps={ENGAGEMENT_PIPELINE} current={g.status} labels={e.engStatus} />
              <ApplicantSummary c={g.candidate} dict={dict} lang={lang} showContact={CONTACT_ENG.includes(g.status)} hiddenNote={t.contactHiddenEng} />
              {g.message && <Message label={t.message} text={g.message} />}
              {g.status !== "REQUESTED" && g.status !== "DECLINED" && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span>
                    {tm.counselor}: <strong className="text-slate-800">{g.counselor?.name ?? tm.none}</strong>
                  </span>
                  {role === "OWNER" ? (
                    <form action={assignCounselor} className="flex items-center gap-1">
                      <input type="hidden" name="id" value={g.id} />
                      <select name="counselorId" defaultValue={g.counselorId ?? ""} aria-label={tm.counselor} className="h-8 rounded-lg border bg-white px-2 text-xs">
                        <option value="">{tm.none}</option>
                        {members.map((m) => (
                          <option key={m.userId} value={m.userId}>
                            {m.user.name}
                          </option>
                        ))}
                      </select>
                      <button className="h-8 rounded-lg border bg-white px-2 text-xs hover:bg-slate-50">{tm.assign}</button>
                    </form>
                  ) : (
                    !g.counselorId && (
                      <form action={assignCounselor}>
                        <input type="hidden" name="id" value={g.id} />
                        <input type="hidden" name="counselorId" value={user.id} />
                        <button className="h-8 rounded-lg border bg-white px-2 text-xs hover:bg-slate-50">{tm.takeIt}</button>
                      </form>
                    )
                  )}
                </div>
              )}
              <Link href={`/${lang}/org/applications/${g.id}/cv`} className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline">
                <Icon name="clipboard" className="size-3.5" />
                {dict.cvDoc.view}
              </Link>
              <InternalPanel kind="eng" id={g.id} notes={g.notes} userId={user.id} isOwner={role === "OWNER"} lang={lang} dict={dict} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <MoveButtons action={transitionEngagement} id={g.id} options={nextEngagementStatuses(g.status, "ORG")} labels={e.engStatus} dangerous="DECLINED" dangerLabel={t.decline} />
                <div className="flex gap-2">
                  {canSchedule("eng", g.status) && <ThreadLink lang={lang} href={`/messages/eng/${g.id}`} label={dict.meetings.scheduleLink} icon="calendar" />}
                  <ThreadLink lang={lang} href={canMessage("eng", g.status) ? `/messages/eng/${g.id}` : null} label={dict.messages.open} />
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    );
  }

  // 학생 확인 전 대행 초안(PENDING_STUDENT)은 대학에 보이지 않는다
  const base = { orgId: org.id, oppType: kind, ...(oppFilter ? { oppId: oppFilter } : {}) };
  const stage = typeof sp.stage === "string" && visibleToOrg(sp.stage) && (APPLICATION_STATUSES as readonly string[]).includes(sp.stage) ? sp.stage : null;
  const [counts, role] = await Promise.all([db.application.groupBy({ by: ["status"], where: { ...base, status: { not: "PENDING_STUDENT" } }, _count: true }), orgRole(user.id, org.id)]);
  const total = counts.reduce((a, c) => a + c._count, 0);
  const stageHref = (s: string | null) => `/${lang}/org/applications?${new URLSearchParams({ ...(oppFilter ? { opp: oppFilter } : {}), ...(s ? { stage: s } : {}) })}`;
  const stageBar = total > 0 && (
    <nav aria-label={dict.hiring.stages} className="flex flex-wrap gap-2 text-sm">
      {[null, ...APPLICATION_STATUSES.filter((s) => counts.some((c) => c.status === s))].map((s) => (
        <Link key={s ?? "all"} href={stageHref(s)} aria-current={stage === s ? "true" : undefined} className={`rounded-full px-3 py-1 ${stage === s ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
          {s ? e.appStatus[s as keyof typeof e.appStatus] : t.filterAll} {s ? counts.find((c) => c.status === s)?._count : total}
        </Link>
      ))}
    </nav>
  );
  const apps = await db.application.findMany({
    where: { ...base, status: stage ?? { not: "PENDING_STUDENT" } },
    orderBy: { createdAt: "desc" },
    include: { candidate: { include: candidateInclude }, offer: true, deployment: true, pathway: { select: { title: true } }, notes: noteInclude, evaluations: { include: { author: { select: { name: true } } }, orderBy: { createdAt: "asc" } } },
  });
  if (apps.length === 0)
    return (
      <div className="space-y-4">
        {stageBar}
        <EmptyState>{t.empty}</EmptyState>
      </div>
    );
  const opps = await loadOpportunityMap(apps);
  const l = dict.linkage;
  const agencyIds = [...new Set(apps.map((a) => a.submittedByAgencyId).filter((x): x is string => !!x))];
  const agencies = new Map((await db.organization.findMany({ where: { id: { in: agencyIds } }, select: { id: true, nameKo: true, nameVi: true, nameEn: true } })).map((o) => [o.id, o]));
  const agentIds = [...new Set(apps.map((a) => a.deployment?.agentOrgId).filter((x): x is string => !!x))];
  const agents = new Map((await db.organization.findMany({ where: { id: { in: agentIds } }, select: { id: true, nameKo: true, nameVi: true, nameEn: true } })).map((o) => [o.id, orgName(o, lang)]));

  return (
    <div className="space-y-4">
      {oppFilter && <ClearFilter lang={lang} label={t.filterAll} />}
      {stageBar}
      <a href={`/api/org/applicants?${new URLSearchParams({ lang, ...(oppFilter ? { opp: oppFilter } : {}), ...(stage ? { stage } : {}) })}`} download className={`${btn.base} ${btn.secondary} h-9 px-3 text-xs`}>
        {dict.cvDoc.csv}
      </a>
      {apps.map((a) => {
        const opp = opps.get(a.oppId) ?? null;
        const visa = opp ? needsVisa(opp) : kind === "UNIV_PROGRAM";
        const facts = toCandidateFacts(a.candidate, a.candidate.user.locale);
        const verdict = opp ? evaluate(facts, opp) : null;
        const offer = a.offer;
        // 조건부 제안이 진행 중이면 '합격'은 조건 충족 확인으로만 넘어간다
        const moves = nextApplicationStatuses(a.status, "ORG", visa).filter((to) => !(to === "ACCEPTED" && offer && offer.status !== "MET"));
        const agency = a.submittedByAgencyId ? agencies.get(a.submittedByAgencyId) : undefined;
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
            {agency && (
              <p className="text-xs text-violet-700">
                {l.proxyFrom}: {orgName(agency, lang)}
                {a.studentConfirmedAt ? ` · ${l.studentConfirmed} ${date(a.studentConfirmedAt, lang)}` : ""}
              </p>
            )}
            {a.pathway && (
              <p className="text-xs text-violet-700">
                {dict.pathway.label}: {a.pathway.title}
              </p>
            )}
            <Pipeline steps={APPLICATION_PIPELINE(visa)} current={a.status} labels={e.appStatus} />
            <ApplicantSummary c={a.candidate} dict={dict} lang={lang} showContact={CONTACT_APP.includes(a.status)} hiddenNote={t.contactHidden} />
            {a.deployment && a.deployment.status !== "CANCELLED" && <DeploymentTracker dep={a.deployment} agentName={agents.get(a.deployment.agentOrgId)} dict={dict} lang={lang} />}
            {a.message && <Message label={t.message} text={a.message} />}
            {offer && (
              <div className="space-y-2 rounded-xl border border-brand-100 bg-brand-50/60 p-3 text-sm">
                <p className="font-medium text-brand-900">
                  {l.offerTitle} · {l.offerStatus[offer.status as keyof typeof l.offerStatus]}
                </p>
                <p className="text-xs text-slate-600">
                  {[offer.minTopik && `TOPIK ${offer.minTopik}+`, offer.minIelts && `IELTS ${offer.minIelts}+`, offer.scholarshipPct && fill(l.scholarshipLine, { pct: offer.scholarshipPct }), offer.deadline && fill(l.deadlineLine, { date: date(offer.deadline, lang) })]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {nextOfferStatuses(offer.status, "ORG").length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {nextOfferStatuses(offer.status, "ORG").includes("MET") &&
                      (offerConditionMet(offer, facts) ? (
                        <SettleButton id={offer.id} to="MET" label={l.confirmMet} primary />
                      ) : (
                        <span className="text-xs text-amber-700">{l.notMetYet}</span>
                      ))}
                    <SettleButton id={offer.id} to="WITHDRAWN" label={l.withdrawOffer} />
                  </div>
                )}
              </div>
            )}
            {kind === "UNIV_PROGRAM" && OFFERABLE_STAGES.includes(a.status) && (!offer || ["WITHDRAWN", "DECLINED"].includes(offer.status)) && <OfferForm applicationId={a.id} dict={dict} />}
            <Link href={`/${lang}/org/applications/${a.id}/cv`} className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline">
              <Icon name="clipboard" className="size-3.5" />
              {dict.cvDoc.view}
            </Link>
            <InternalPanel kind="app" id={a.id} notes={a.notes} evaluations={a.evaluations} userId={user.id} isOwner={role === "OWNER"} lang={lang} dict={dict} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <MoveButtons action={transitionApplication} id={a.id} options={moves} labels={e.appStatus} dangerous="REJECTED" dangerLabel={t.reject} />
              <div className="flex gap-2">
                {canSchedule("app", a.status) && <ThreadLink lang={lang} href={`/messages/app/${a.id}`} label={dict.meetings.scheduleLink} icon="calendar" />}
                <ThreadLink lang={lang} href={canMessage("app", a.status) ? `/messages/app/${a.id}` : null} label={dict.messages.open} />
              </div>
            </div>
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

function SettleButton({ id, to, label, primary }: { id: string; to: string; label: string; primary?: boolean }) {
  return (
    <form action={settleOffer}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="to" value={to} />
      <button className={`${btn.base} h-8 px-3 text-xs ${primary ? btn.primary : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{label}</button>
    </form>
  );
}

function ThreadLink({ lang, href, label, icon = "chat" }: { lang: Locale; href: string | null; label: string; icon?: "chat" | "calendar" }) {
  if (!href) return null;
  return (
    <Link href={`/${lang}${href}`} className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>
      <Icon name={icon} className="size-3.5" />
      {label}
    </Link>
  );
}
