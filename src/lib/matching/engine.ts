import "server-only";
import { openNow, publicOrgWhere } from "@/lib/publicWhere";
import { db } from "@/lib/db";
import { aiConfigured } from "@/lib/ai/claude";
import { finishRun, startRun, type RunStatus } from "@/lib/ai/runs";
import { getCandidateProfile, toCandidateFacts, type CandidateProfileFull } from "@/lib/candidate";
import { evaluate, orgName, type AnyOpportunity } from "@/lib/opportunities";
import type { OppTypeCode } from "@/lib/domain/catalog";
import type { Verdict } from "@/lib/domain/eligibility";
import { oppSummary, openIssues, prefilterScore, ruleGaps, ruleReasons, toAiFacts, type CandidateMatchInput, type OppMatchInput, type Reason, type StoredGap } from "./features";
import { allow } from "@/lib/ratelimit";
import { readAll, inPages } from "@/lib/pages";
import { similarities } from "./vectors";
import { guardRankings, passRate, type AiRanking, type GuardItem } from "./guard";
import { claudeReranker, DEFAULT_WEIGHTS, type Reranker, type RerankOutcome } from "./rerank";

// 매칭 파이프라인 (docs/04-matching-engine.md §2): ② 규칙 → ③ 후보 생성(사전 점수) → ④ AI 재순위 → ⑤ Guard → ⑥ 저장
// 임베딩 검색(pgvector)은 데이터가 늘어나면 ③ 단계에 추가한다. 지금은 규칙 통과 집합 전체에 사전 점수를 매겨 상위 K개를 고른다.

export const TOP_K_CANDIDATE = 15;
export const TOP_K_ORG = 20;
/** 하루 AI 재순위 횟수 상한 (넘으면 규칙 점수로 계산 — 비용 보호) */
const AI_RUNS_PER_DAY = { candidate: 20, org: 60 };
const MIN_PASS_RATE = 0.7; // 이보다 낮으면 한 번 다시 요청

const orgSelect = { select: { id: true, nameKo: true, nameVi: true, nameEn: true, country: true, region: true, verifyStatus: true, type: true, plan: true, planUntil: true } } as const;

export async function hasAiConsent(userId: string) {
  return !!(await db.consent.findFirst({ where: { userId, kind: "AI_PROCESSING", revokedAt: null }, select: { id: true } }));
}

export function toMatchInput(p: Omit<CandidateProfileFull, "cvText">, locale: string): CandidateMatchInput {
  return {
    ...toCandidateFacts(p, locale),
    goals: p.goals,
    skills: p.skills,
    summary: p.summary,
    jobCategories: p.jobPreference?.jobCategories ?? [],
    minSalary: p.jobPreference?.minSalary ?? null,
    salaryCurrency: p.jobPreference?.salaryCurrency ?? null,
    majors: p.studyPreference?.majors ?? [],
  };
}

export function toOppInput(o: AnyOpportunity): OppMatchInput {
  const base = { id: o.data.id, title: o.data.title, orgName: orgName(o.data.org, "ko"), description: o.data.description ?? "" };
  if (o.type === "JOB") {
    const d = o.data;
    return {
      ...base,
      type: "JOB",
      category: d.category,
      workCountry: d.workCountry,
      region: d.region,
      visaTypes: d.visaTypes,
      minTopik: d.minTopik,
      minExperienceMonths: d.minExperienceMonths,
      minEdu: d.minEdu,
      salaryMin: d.salaryMin,
      salaryMax: d.salaryMax,
      currency: d.currency,
      housing: d.housing,
    };
  }
  if (o.type === "AGENCY_SERVICE") {
    const d = o.data;
    return {
      ...base,
      type: "AGENCY_SERVICE",
      levels: d.levels,
      scope: d.scope,
      feeAmount: d.feeAmount,
      feeCurrency: d.feeCurrency,
      consultLangs: d.consultLangs,
      branches: d.branches,
      online: d.online,
    };
  }
  const d = o.data;
  return {
    ...base,
    type: "UNIV_PROGRAM",
    level: d.level,
    major: d.major,
    intake: d.intake,
    minTopik: d.minTopik,
    minIelts: d.minIelts,
    minGpa: d.minGpa,
    minFundsUsd: d.minFundsUsd,
    tuitionKrwPerSem: d.tuitionKrwPerSem,
    region: d.org.region,
  };
}

export async function allPublicOpportunities(): Promise<AnyOpportunity[]> {
  const where = openNow();
  const [jobs, services, programs] = await Promise.all([
    readAll((q) => db.jobPosting.findMany({ where, include: { org: orgSelect }, ...q })),
    readAll((q) => db.agencyService.findMany({ where: publicOrgWhere, include: { org: orgSelect }, ...q })),
    readAll((q) => db.universityProgram.findMany({ where, include: { org: orgSelect }, ...q })),
  ]);
  return [
    ...jobs.map((data) => ({ type: "JOB" as const, data })),
    ...services.map((data) => ({ type: "AGENCY_SERVICE" as const, data })),
    ...programs.map((data) => ({ type: "UNIV_PROGRAM" as const, data })),
  ];
}

type Scored<T> = { key: string; subject: T; verdict: Verdict; prefilter: number; ruleReasons: Reason[] };

type FinalItem = { score: number; source: "AI" | "RULES"; reasons: Reason[]; gaps: StoredGap[] };

/** AI 결과(검증 후)와 규칙 기반 대체값을 합친다. AI가 빠뜨린 항목은 규칙 기반으로 남긴다. */
function merge<T>(scored: Scored<T>[], ai: AiRanking[] | null): Map<string, FinalItem> {
  const byId = new Map((ai ?? []).map((r) => [r.id, r]));
  const out = new Map<string, FinalItem>();
  for (const s of scored) {
    const r = byId.get(s.key);
    const gaps = ruleGaps(s.verdict).map((g) => {
      const a = r?.gapActions.find((x) => x.ruleId === g.code);
      return a ? { ...g, action: { ko: a.ko, vi: a.vi, en: a.en } } : g;
    });
    out.set(
      s.key,
      r ? { score: r.score, source: "AI", reasons: r.reasons.length ? r.reasons : s.ruleReasons, gaps } : { score: Math.round(s.prefilter), source: "RULES", reasons: s.ruleReasons, gaps },
    );
  }
  return out;
}

async function rerankWithGuard(call: () => Promise<RerankOutcome>, items: GuardItem[]) {
  let outcome = await call();
  if (outcome.status !== "OK") return { outcome, guard: null };
  let guard = guardRankings(outcome.rankings, items);
  if (passRate(guard) < MIN_PASS_RATE) {
    const retry = await call();
    if (retry.status === "OK") {
      const g2 = guardRankings(retry.rankings, items);
      if (passRate(g2) >= passRate(guard)) {
        outcome = retry;
        guard = g2;
      }
    }
  }
  return { outcome, guard };
}

export type MatchRunResult = { runId: string; status: RunStatus; count: number; source: "AI" | "RULES" };

/** 후보자 1명 → 추천 피드 (TO_CANDIDATE) */
export async function runCandidateMatching(userId: string, reranker: Reranker = claudeReranker): Promise<MatchRunResult | null> {
  const [profile, user] = await Promise.all([getCandidateProfile(userId), db.user.findUnique({ where: { id: userId }, select: { locale: true } })]);
  if (!profile || !user) return null;
  const run = await startRun("RERANK_CANDIDATE", profile.id);
  const input = toMatchInput(profile, user.locale);

  const scored: Scored<{ opp: AnyOpportunity; oppInput: OppMatchInput }>[] = [];
  const opps = await allPublicOpportunities();
  // 로컬 임베딩 의미 유사도 (없으면 가점 없음)
  const sim = await similarities(
    { type: "CANDIDATE", id: profile.id },
    opps.map((o) => ({ type: o.type, id: o.data.id })),
  );
  for (const opp of opps) {
    const verdict = evaluate(input, opp);
    if (verdict.status === "INELIGIBLE") continue; // 규칙 우선: 지원 불가는 추천하지 않는다
    const oppInput = toOppInput(opp);
    const prefilter = prefilterScore(input, oppInput, verdict, sim.get(`${opp.type}:${opp.data.id}`) ?? null).score;
    scored.push({ key: opp.data.id, subject: { opp, oppInput }, verdict, prefilter, ruleReasons: ruleReasons(input, oppInput, verdict) });
  }
  scored.sort((a, b) => b.prefilter - a.prefilter);
  const top = scored.slice(0, TOP_K_CANDIDATE);

  let status: RunStatus = "FALLBACK_RULES";
  let ai: AiRanking[] | null = null;
  let model: string | null = null;
  let usage = null;
  let checked = 0;
  let dropped = 0;
  let error: string | null = null;

  const facts = toAiFacts(input);
  if (top.length > 0 && aiConfigured() && (await hasAiConsent(userId)) && (await allow(`aimatch:u:${userId}`, AI_RUNS_PER_DAY.candidate, 86400))) {
    const items: GuardItem[] = top.map((s) => ({ id: s.key, facts, opp: s.subject.oppInput, openRuleCodes: openIssues(s.verdict).map((r) => r.code) }));
    const { outcome, guard } = await rerankWithGuard(
      () =>
        reranker({
          direction: "TO_CANDIDATE",
          weights: DEFAULT_WEIGHTS,
          candidate: facts,
          items: top.map((s) => ({ id: s.key, opportunity: oppSummary(s.subject.oppInput), ruleStatus: s.verdict.status, issues: openIssues(s.verdict), prefilterScore: s.prefilter })),
        }),
      items,
    );
    model = outcome.model ?? null;
    usage = outcome.usage ?? null;
    if (outcome.status === "OK" && guard) {
      ai = guard.rankings;
      checked = guard.checked;
      dropped = guard.dropped;
      status = "OK";
    } else {
      status = outcome.status === "REFUSED" ? "REFUSED" : "ERROR";
      error = outcome.status === "OK" ? null : outcome.error;
    }
  }

  const final = merge(top, ai);
  await db.$transaction([
    ...top.map((s) => {
      const f = final.get(s.key)!;
      const data = {
        orgId: s.subject.opp.data.org.id,
        ruleStatus: s.verdict.status,
        prefilterScore: s.prefilter,
        score: f.score,
        source: f.source,
        reasons: f.reasons,
        gaps: f.gaps,
        guardDropped: 0,
        runId: run.id,
      };
      return db.match.upsert({
        where: { direction_candidateId_oppType_oppId: { direction: "TO_CANDIDATE", candidateId: profile.id, oppType: s.subject.opp.type, oppId: s.key } },
        create: { direction: "TO_CANDIDATE", candidateId: profile.id, oppType: s.subject.opp.type, oppId: s.key, ...data },
        update: data,
      });
    }),
    // 이번 실행에 없는 예전 추천은 지운다 (피드백이 남은 것은 학습용으로 보존하되 피드에는 나오지 않음)
    db.match.deleteMany({ where: { direction: "TO_CANDIDATE", candidateId: profile.id, NOT: { runId: run.id }, feedback: null } }),
  ]);
  await finishRun(run.id, { status, model, usage, guardChecked: checked, guardDropped: dropped, error });
  return { runId: run.id, status, count: top.length, source: ai ? "AI" : "RULES" };
}

/** 기회 1건 → 기관 역추천 (TO_ORG). AI 처리에 동의한 후보자만 AI 입력에 들어간다. */
export async function runOrgMatching(opp: AnyOpportunity, reranker: Reranker = claudeReranker): Promise<MatchRunResult> {
  const run = await startRun("RERANK_ORG", opp.data.id);
  const oppInput = toOppInput(opp);
  const readProfiles = (q: { take: number; orderBy: { id: "asc" }; cursor?: { id: string }; skip?: number }) =>
    db.candidateProfile.findMany({
      ...q,
      // 대리 등록 후 본인 확인 전 계정은 추천하지 않는다
      // 본인이 기관 노출을 끈 후보자도 뺀다
      where: { user: { status: "ACTIVE" }, searchable: true },
      omit: { cvText: true }, // 비교에 쓰지 않는 긴 글은 읽지 않는다
      include: {
        jobPreference: true,
        studyPreference: true,
        languageScores: { orderBy: { takenAt: "desc" } },
        user: { select: { id: true, locale: true, consents: { where: { kind: "AI_PROCESSING", revokedAt: null }, select: { id: true } } } },
      },
    });

  // 나눠 읽으면서 그때까지의 상위 K명만 남긴다
  let top: Scored<{ input: CandidateMatchInput; aiOk: boolean }>[] = [];
  for await (const profiles of inPages(readProfiles)) {
    const sim = await similarities(
      { type: opp.type, id: opp.data.id },
      profiles.map((p) => ({ type: "CANDIDATE" as const, id: p.id })),
    );
    for (const p of profiles) {
      const input = toMatchInput(p, p.user.locale);
      const verdict = evaluate(input, opp);
      if (verdict.status === "INELIGIBLE") continue;
      const prefilter = prefilterScore(input, oppInput, verdict, sim.get(`CANDIDATE:${p.id}`) ?? null).score;
      top.push({ key: p.id, subject: { input, aiOk: p.user.consents.length > 0 }, verdict, prefilter, ruleReasons: [] });
    }
    top = top.sort((a, b) => b.prefilter - a.prefilter).slice(0, TOP_K_ORG);
  }
  top = top.map((s) => ({ ...s, ruleReasons: ruleReasons(s.subject.input, oppInput, s.verdict) }));

  // 익명 별칭(c1, c2…)으로 보낸다
  const aiItems = top.filter((s) => s.subject.aiOk).map((s, i) => ({ alias: `c${i + 1}`, s }));
  let status: RunStatus = "FALLBACK_RULES";
  let ai: AiRanking[] | null = null;
  let model: string | null = null;
  let usage = null;
  let checked = 0;
  let dropped = 0;
  let error: string | null = null;

  if (aiItems.length > 0 && aiConfigured() && (await allow(`aimatch:o:${opp.data.org.id}`, AI_RUNS_PER_DAY.org, 86400))) {
    const items: GuardItem[] = aiItems.map(({ alias, s }) => ({ id: alias, facts: toAiFacts(s.subject.input), opp: oppInput, openRuleCodes: openIssues(s.verdict).map((r) => r.code) }));
    const { outcome, guard } = await rerankWithGuard(
      () =>
        reranker({
          direction: "TO_ORG",
          weights: DEFAULT_WEIGHTS,
          opportunity: oppSummary(oppInput),
          items: aiItems.map(({ alias, s }) => ({ id: alias, candidate: toAiFacts(s.subject.input), ruleStatus: s.verdict.status, issues: openIssues(s.verdict), prefilterScore: s.prefilter })),
        }),
      items,
    );
    model = outcome.model ?? null;
    usage = outcome.usage ?? null;
    if (outcome.status === "OK" && guard) {
      const back = new Map(aiItems.map(({ alias, s }) => [alias, s.key]));
      ai = guard.rankings.map((r) => ({ ...r, id: back.get(r.id)! }));
      checked = guard.checked;
      dropped = guard.dropped;
      status = "OK";
    } else {
      status = outcome.status === "REFUSED" ? "REFUSED" : "ERROR";
      error = outcome.status === "OK" ? null : outcome.error;
    }
  }

  const final = merge(top, ai);
  await db.$transaction([
    ...top.map((s) => {
      const f = final.get(s.key)!;
      const data = { orgId: opp.data.org.id, ruleStatus: s.verdict.status, prefilterScore: s.prefilter, score: f.score, source: f.source, reasons: f.reasons, gaps: f.gaps, runId: run.id };
      return db.match.upsert({
        where: { direction_candidateId_oppType_oppId: { direction: "TO_ORG", candidateId: s.key, oppType: opp.type, oppId: opp.data.id } },
        create: { direction: "TO_ORG", candidateId: s.key, oppType: opp.type, oppId: opp.data.id, ...data },
        update: data,
      });
    }),
    db.match.deleteMany({ where: { direction: "TO_ORG", oppType: opp.type, oppId: opp.data.id, NOT: { runId: run.id }, feedback: null } }),
  ]);
  await finishRun(run.id, { status, model, usage, guardChecked: checked, guardDropped: dropped, error });
  return { runId: run.id, status, count: top.length, source: ai ? "AI" : "RULES" };
}

/** 최근 실행 기준 추천 목록 */
export async function latestMatches(where: { direction: "TO_CANDIDATE"; candidateId: string } | { direction: "TO_ORG"; oppType: OppTypeCode; oppId: string }) {
  const subjectId = where.direction === "TO_CANDIDATE" ? where.candidateId : where.oppId;
  const run = await db.aiRun.findFirst({
    where: { kind: where.direction === "TO_CANDIDATE" ? "RERANK_CANDIDATE" : "RERANK_ORG", subjectId, finishedAt: { not: null } },
    orderBy: { startedAt: "desc" },
  });
  if (!run) return { run: null, matches: [] };
  const matches = await db.match.findMany({ where: { ...where, runId: run.id }, orderBy: [{ score: "desc" }, { prefilterScore: "desc" }] });
  return { run, matches };
}
