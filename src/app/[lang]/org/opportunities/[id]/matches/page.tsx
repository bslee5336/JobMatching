import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth/org";
import { oppKindOf } from "@/lib/org-opportunities";
import { latestMatches } from "@/lib/matching/engine";
import type { Reason, StoredGap } from "@/lib/matching/features";
import { getOpportunity } from "@/lib/opportunities";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { date, fill } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { FeedbackButtons, MatchExplain, ScoreRing, SourcePill } from "@/components/MatchParts";
import { VerdictBadge } from "@/components/EligibilityPanel";
import { RefreshOrgMatches } from "@/components/RefreshMatches";
import { InviteCandidateForm } from "@/components/HiringForms";
import { searchSideOf } from "@/lib/domain/hiring";
import { Alert } from "@/components/form";
import { Pill } from "@/components/Pill";
import { Card, Icon } from "@/components/ui";

export default function OrgMatchesPage({ params }: PageProps<"/[lang]/org/opportunities/[id]/matches">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <OrgMatches params={params} />
      </Suspense>
    </div>
  );
}

async function OrgMatches({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang, id } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const { org } = await requireOrg(lang);
  const kind = oppKindOf(org.type);
  if (!kind) notFound();
  const opp = await getOpportunity(kind, id, false);
  if (!opp || opp.data.org.id !== org.id) notFound(); // 다른 기관의 항목
  const t = dict.match;
  const e = dict.enums;

  const { run, matches } = await latestMatches({ direction: "TO_ORG", oppType: kind, oppId: id });
  // 블라인드: 이름·연락처·생년월일·거주지 없이 매칭에 쓴 정보만 보여 준다
  const profiles = await db.candidateProfile.findMany({
    where: { id: { in: matches.map((m) => m.candidateId) } },
    select: { id: true, highestEdu: true, experienceMonths: true, skills: true, languageScores: { select: { test: true, level: true, score: true } } },
  });
  const canInvite = !!searchSideOf(org.type) && org.verifyStatus === "VERIFIED" && opp.data.status === "OPEN";
  const byId = new Map(profiles.map((p) => [p.id, p]));

  return (
    <div className="space-y-6">
      <Link href={`/${lang}/org/opportunities`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <Icon name="arrow" className="size-4 rotate-180" />
        {t.back}
      </Link>
      <PageHeader title={`${t.orgTitle} · ${opp.data.title}`} subtitle={t.orgSubtitle} actions={<RefreshOrgMatches type={kind} id={id} dict={dict} />} />
      {run && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Icon name="clock" className="size-3.5" />
          {fill(t.lastRun, { date: date(run.finishedAt ?? run.startedAt, lang) })}
          {(run.status === "ERROR" || run.status === "REFUSED") && <span className="text-amber-700">· {t.aiFailed}</span>}
        </p>
      )}
      <Alert tone="info">
        {t.aiNotice} {t.orgConsentNote}
      </Alert>
      {matches.length === 0 ? (
        <EmptyState>{t.orgEmpty}</EmptyState>
      ) : (
        <ul className="space-y-3">
          {matches.map((m, i) => {
            const p = byId.get(m.candidateId);
            if (!p) return null;
            const topik = Math.max(0, ...p.languageScores.filter((s) => s.test.startsWith("TOPIK")).map((s) => s.level ?? 0));
            const ielts = Math.max(0, ...p.languageScores.filter((s) => s.test === "IELTS").map((s) => s.score ?? 0));
            return (
              <li key={m.id}>
                <Card className="p-5">
                  <div className="flex gap-4">
                    <ScoreRing score={m.score} label={t.score} />
                    <div className="min-w-0 flex-1 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{fill(t.candidateAlias, { n: i + 1 })}</span>
                        <VerdictBadge status={m.ruleStatus as "ELIGIBLE" | "NEEDS_ACTION"} dict={dict} />
                        <SourcePill source={m.source} dict={dict} />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {p.highestEdu && <Pill>{e.edu[p.highestEdu as keyof typeof e.edu]}</Pill>}
                        {p.experienceMonths != null && <Pill>{fill(t.expMonths, { n: p.experienceMonths })}</Pill>}
                        {topik > 0 && <Pill tone="brand">TOPIK {topik}</Pill>}
                        {ielts > 0 && <Pill tone="brand">IELTS {ielts}</Pill>}
                        {p.skills.slice(0, 4).map((s) => (
                          <Pill key={s}>{s}</Pill>
                        ))}
                      </div>
                      <MatchExplain reasons={m.reasons as Reason[]} gaps={m.gaps as StoredGap[]} lang={lang} dict={dict} />
                      {canInvite && <InviteCandidateForm candidateId={m.candidateId} opps={[{ id, title: opp.data.title }]} dict={dict} />}
                      <FeedbackButtons id={m.id} feedback={m.feedback} dict={dict} />
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
