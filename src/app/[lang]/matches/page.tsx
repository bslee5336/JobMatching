import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireCandidate } from "@/lib/auth/org";
import { aiConfigured } from "@/lib/ai/claude";
import { hasAiConsent, latestMatches } from "@/lib/matching/engine";
import type { Reason, StoredGap } from "@/lib/matching/features";
import { loadOpportunityMap, orgName } from "@/lib/opportunities";
import { OPP_SLUG } from "@/lib/domain/catalog";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, fill } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { AiConsentCard, FeedbackButtons, MatchExplain, ScoreRing, SourcePill } from "@/components/MatchParts";
import { OppFacts } from "@/components/OpportunityCards";
import { VerdictBadge } from "@/components/EligibilityPanel";
import { RefreshMyMatches } from "@/components/RefreshMatches";
import { CvUpload } from "@/components/CvUpload";
import { Alert } from "@/components/form";
import { Pill } from "@/components/Pill";
import { Card, Icon, btn } from "@/components/ui";

export default async function MatchesPage({ params }: PageProps<"/[lang]/matches">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <Matches lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Matches({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await requireCandidate(lang);
  const profile = await db.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true, cvUploadedAt: true, documents: { where: { kind: "RESUME" }, select: { title: true } } } });
  if (!profile) notFound();
  const t = dict.match;
  const [consent, { run, matches }] = await Promise.all([hasAiConsent(user.id), latestMatches({ direction: "TO_CANDIDATE", candidateId: profile.id })]);
  const opps = await loadOpportunityMap(matches);
  const configured = aiConfigured();

  return (
    <div className="space-y-6">
      <PageHeader title={t.title} subtitle={t.subtitle} actions={<RefreshMyMatches dict={dict} />} />
      <CvUpload lang={lang} dict={dict} aiOn={consent && configured} current={profile.cvUploadedAt && profile.documents[0] ? { title: profile.documents[0].title, date: date(profile.cvUploadedAt, lang) } : null} />
      {!consent && <AiConsentCard granted={false} configured={configured} dict={dict} />}
      {run && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Icon name="clock" className="size-3.5" />
          {fill(t.lastRun, { date: date(run.finishedAt ?? run.startedAt, lang) })}
          {run.status === "FALLBACK_RULES" && <span>· {t.rulesOnlyNote}</span>}
          {(run.status === "ERROR" || run.status === "REFUSED") && <span className="text-amber-700">· {t.aiFailed}</span>}
        </div>
      )}
      <Alert tone="info">{t.aiNotice}</Alert>

      {matches.length === 0 ? (
        <EmptyState
          action={
            <Link href={`/${lang}/profile`} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
              {dict.dash.goProfile}
            </Link>
          }
        >
          {t.empty}
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {matches.map((m) => {
            const opp = opps.get(m.oppId);
            if (!opp) return null;
            return (
              <li key={m.id}>
                <Card className="p-5">
                  <div className="flex gap-4">
                    <ScoreRing score={m.score} label={t.score} />
                    <div className="min-w-0 flex-1 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Pill tone="brand">{dict.enums.oppType[opp.type]}</Pill>
                        <VerdictBadge status={m.ruleStatus as "ELIGIBLE" | "NEEDS_ACTION"} dict={dict} />
                        <SourcePill source={m.source} dict={dict} />
                      </div>
                      <div>
                        <Link href={`/${lang}/opportunities/${OPP_SLUG[opp.type]}/${opp.data.id}`} className="font-semibold text-slate-900 hover:text-brand-700">
                          {opp.data.title}
                        </Link>
                        <p className="text-sm text-slate-500">{orgName(opp.data.org, lang)}</p>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        <OppFacts opp={opp} dict={dict} lang={lang} />
                      </div>
                      <MatchExplain reasons={m.reasons as Reason[]} gaps={m.gaps as StoredGap[]} lang={lang} dict={dict} />
                      <div className="flex items-center justify-between gap-3">
                        <FeedbackButtons id={m.id} feedback={m.feedback} dict={dict} />
                        <Link href={`/${lang}/opportunities/${OPP_SLUG[opp.type]}/${opp.data.id}`} className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>
                          {t.view}
                          <Icon name="arrow" className="size-3.5" />
                        </Link>
                      </div>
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
