import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCandidateProfile, toCandidateFacts } from "@/lib/candidate";
import { hasAiConsent, latestMatches, toMatchInput } from "@/lib/matching/engine";
import { toAiFacts } from "@/lib/matching/features";
import { loadOpportunityMap } from "@/lib/opportunities";
import { activePartnerUniversities, delegableEngagementWhere, hasDelegation, proxyVerdict } from "@/lib/linkage";
import { ORG_OPP_TYPE, type OppTypeCode } from "@/lib/domain/catalog";
import { searchKnowledge, tool, type ToolContext, type ToolDef } from "./tools";
import { planForAi, studyPlanFor } from "@/lib/studyPath";

// 기관(AI-05)·유학원(AI-11) 도우미 도구.
// - 기관 id는 서버가 주입한다. 모델은 다른 기관의 데이터를 지정할 수 없다.
// - 후보자 프로필 내용은 그 후보자가 AI 처리에 동의했을 때만 모델에 보낸다. 동의하지 않은 사람은 건수만 센다.
// - 이름·연락처·생년월일은 보내지 않는다 (지원 id와 화면 링크로 가리킨다). 쓰기 작업은 없다.

type Json = Record<string, unknown>;

async function myOrg(ctx: ToolContext) {
  return db.organization.findUniqueOrThrow({ where: { id: ctx.orgId }, select: { id: true, type: true } });
}

/** 동의한 후보자만 AI용 사실 정보, 아니면 null */
async function factsIfConsented(userId: string, locale: string) {
  if (!(await hasAiConsent(userId))) return null;
  const p = await getCandidateProfile(userId);
  return p ? toAiFacts(toMatchInput(p, locale)) : null;
}

const knowledge: ToolDef = {
  tool: tool(
    "search_knowledge",
    "Search the platform's official guides about visas (D-4, D-2, E-7, E-9/EPS, D-10), TOPIK, procedures, fees and broker warnings. Use it before answering any visa, legal or procedure question, and cite the sourceUrl.",
    { query: { type: "string", description: "Short search words" } },
    ["query"],
  ),
  input: z.object({ query: z.string().min(1).max(200) }),
  run: async (q: { query: string }, ctx) => {
    const { results } = await searchKnowledge(q.query, ctx.locale);
    return { results: results.map((r) => ({ ...r, sourceUrl: r.sourceUrl.startsWith("/") ? `${ctx.baseUrl}/${ctx.locale}${r.sourceUrl}` : r.sourceUrl })) };
  },
};

async function myOpportunities(orgId: string, kind: OppTypeCode) {
  const sel = { id: true, title: true, status: true, createdAt: true } as const;
  if (kind === "JOB") return db.jobPosting.findMany({ where: { orgId }, select: sel, orderBy: { createdAt: "desc" } });
  if (kind === "AGENCY_SERVICE") return db.agencyService.findMany({ where: { orgId }, select: sel, orderBy: { createdAt: "desc" } });
  return db.universityProgram.findMany({ where: { orgId }, select: sel, orderBy: { createdAt: "desc" } });
}

// ───────── 기업·대학 ─────────

export const ORG_TOOLS: Record<string, ToolDef> = {
  list_my_opportunities: {
    tool: tool("list_my_opportunities", "List this organization's own listings (jobs or university programs) with their status and application counts by stage.", {}, []),
    input: z.object({}),
    run: async (_: never, ctx) => {
      const org = await myOrg(ctx);
      const kind = ORG_OPP_TYPE[org.type as keyof typeof ORG_OPP_TYPE];
      if (!kind || kind === "AGENCY_SERVICE") return { opportunities: [] };
      const opps = await myOpportunities(org.id, kind);
      const counts = await db.application.groupBy({ by: ["oppId", "status"], where: { orgId: org.id, status: { not: "PENDING_STUDENT" } }, _count: true });
      return {
        opportunities: opps.map((o) => ({
          opportunityId: o.id,
          title: o.title,
          status: o.status,
          applicationsByStage: Object.fromEntries(counts.filter((c) => c.oppId === o.id).map((c) => [c.status, c._count])),
          applicationsUrl: `${ctx.baseUrl}/${ctx.locale}/org/applications?opp=${o.id}`,
          suggestedCandidatesUrl: `${ctx.baseUrl}/${ctx.locale}/org/opportunities/${o.id}/matches`,
        })),
      };
    },
  },

  search_applicants: {
    tool: tool(
      "search_applicants",
      "Search applicants to this organization's listings. Filters are optional. Profile facts are included only for applicants who consented to AI processing; others are only counted. Names and contact details are never returned.",
      {
        opportunityId: { type: ["string", "null"], description: "Limit to one listing, or null" },
        stage: { type: ["string", "null"], enum: ["SUBMITTED", "SCREENING", "INTERVIEW", "OFFERED", "ACCEPTED", "VISA_PROCESSING", "COMPLETED", "REJECTED", "WITHDRAWN", "VISA_DENIED", null], description: "Application stage, or null" },
        minTopik: { type: ["integer", "null"], description: "Minimum TOPIK level, or null" },
        keyword: { type: ["string", "null"], description: "Word to find in skills or self-introduction, or null" },
      },
      ["opportunityId", "stage", "minTopik", "keyword"],
    ),
    input: z.object({ opportunityId: z.string().nullable(), stage: z.string().nullable(), minTopik: z.number().int().min(0).max(6).nullable(), keyword: z.string().max(100).nullable() }),
    run: async (q: { opportunityId: string | null; stage: string | null; minTopik: number | null; keyword: string | null }, ctx) => {
      const apps = await db.application.findMany({
        where: { orgId: ctx.orgId, status: q.stage ?? { not: "PENDING_STUDENT" }, ...(q.opportunityId ? { oppId: q.opportunityId } : {}) },
        orderBy: { submittedAt: "desc" },
        take: 200,
        include: { candidate: { select: { userId: true, user: { select: { locale: true } } } } },
      });
      const opps = await loadOpportunityMap(apps);
      const out: Json[] = [];
      let withheld = 0;
      for (const a of apps) {
        const p = await getCandidateProfile(a.candidate.userId);
        if (!p) continue;
        const f = toCandidateFacts(p, a.candidate.user.locale);
        if (q.minTopik !== null && (f.topikLevel ?? 0) < q.minTopik) continue;
        if (q.keyword) {
          const k = q.keyword.toLowerCase();
          if (![...p.skills, p.summary ?? ""].some((x) => x.toLowerCase().includes(k))) continue;
        }
        const facts = await factsIfConsented(a.candidate.userId, ctx.locale);
        if (!facts) {
          withheld++;
          continue;
        }
        if (out.length >= 30) continue;
        out.push({ applicationId: a.id, opportunity: opps.get(a.oppId)?.data.title ?? null, stage: a.status, appliedAt: a.submittedAt?.toISOString().slice(0, 10) ?? null, viaAgency: !!a.submittedByAgencyId, facts, url: `${ctx.baseUrl}/${ctx.locale}/org/applications?opp=${a.oppId}` });
      }
      return { matchedWithFacts: out.length, matchedWithoutAiConsent: withheld, applicants: out };
    },
  },

  applicant_summary: {
    tool: tool(
      "applicant_summary",
      "Count this organization's applications by stage and by listing for a period, including how many came through study agencies.",
      { period: { type: "string", enum: ["THIS_MONTH", "LAST_30_DAYS", "ALL"], description: "Period by application date" } },
      ["period"],
    ),
    input: z.object({ period: z.enum(["THIS_MONTH", "LAST_30_DAYS", "ALL"]) }),
    run: async (q: { period: "THIS_MONTH" | "LAST_30_DAYS" | "ALL" }, ctx) => {
      const now = new Date();
      const from = q.period === "THIS_MONTH" ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) : q.period === "LAST_30_DAYS" ? new Date(now.getTime() - 30 * 86_400_000) : null;
      const apps = await db.application.findMany({
        where: { orgId: ctx.orgId, status: { not: "PENDING_STUDENT" }, ...(from ? { submittedAt: { gte: from } } : {}) },
        select: { oppId: true, oppType: true, status: true, submittedByAgencyId: true },
      });
      const opps = await loadOpportunityMap(apps);
      const byStage: Record<string, number> = {};
      const byListing: Record<string, number> = {};
      for (const a of apps) {
        byStage[a.status] = (byStage[a.status] ?? 0) + 1;
        const t = opps.get(a.oppId)?.data.title ?? a.oppId;
        byListing[t] = (byListing[t] ?? 0) + 1;
      }
      return { period: q.period, from: from?.toISOString().slice(0, 10) ?? null, total: apps.length, viaAgency: apps.filter((a) => a.submittedByAgencyId).length, byStage, byListing };
    },
  },

  get_suggested_candidates: {
    tool: tool(
      "get_suggested_candidates",
      "Get the latest AI-suggested (blinded) candidates for one of this organization's listings, with scores and reasons. Suggestions are only from candidates who passed the rule engine.",
      { opportunityId: { type: "string", description: "The listing id from list_my_opportunities" } },
      ["opportunityId"],
    ),
    input: z.object({ opportunityId: z.string().min(1) }),
    run: async (q: { opportunityId: string }, ctx) => {
      const org = await myOrg(ctx);
      const kind = ORG_OPP_TYPE[org.type as keyof typeof ORG_OPP_TYPE] as OppTypeCode | undefined;
      if (!kind) return { error: "unsupported" };
      const own = (await myOpportunities(org.id, kind)).some((o) => o.id === q.opportunityId);
      if (!own) return { error: "not your listing" };
      const { run, matches } = await latestMatches({ direction: "TO_ORG", oppType: kind, oppId: q.opportunityId });
      if (!run) return { error: "no suggestions yet — open the suggested candidates page and refresh", url: `${ctx.baseUrl}/${ctx.locale}/org/opportunities/${q.opportunityId}/matches` };
      return {
        computedAt: run.finishedAt?.toISOString().slice(0, 16),
        url: `${ctx.baseUrl}/${ctx.locale}/org/opportunities/${q.opportunityId}/matches`,
        candidates: matches.slice(0, 15).map((m, i) => ({
          label: `Candidate ${i + 1}`,
          score: m.score ?? m.prefilterScore,
          ruleStatus: m.ruleStatus,
          source: m.source,
          reasons: ((m.reasons ?? []) as { ko?: string; vi?: string; en?: string }[]).map((r) => r[ctx.locale] ?? r.en),
        })),
      };
    },
  },

  search_knowledge: knowledge,
};

// ───────── 유학원 ─────────

export const AGENCY_TOOLS: Record<string, ToolDef> = {
  list_my_students: {
    tool: tool(
      "list_my_students",
      "List students this study agency is counselling (accepted consultations), whether each delegated university applications to the agency, and their proxy applications. Profile facts only for students who consented to AI processing.",
      {},
      [],
    ),
    input: z.object({}),
    run: async (_: never, ctx) => {
      const engs = await db.agencyEngagement.findMany({
        where: delegableEngagementWhere(ctx.orgId),
        orderBy: { updatedAt: "desc" },
        take: 100,
        include: { service: { select: { title: true } }, candidate: { select: { id: true, userId: true } } },
      });
      const students: Json[] = [];
      let withheld = 0;
      for (const [i, g] of engs.entries()) {
        const facts = await factsIfConsented(g.candidate.userId, ctx.locale);
        const delegated = await hasDelegation(g.candidate.userId, ctx.orgId);
        const proxy = await db.application.findMany({ where: { candidateId: g.candidate.id, submittedByAgencyId: ctx.orgId }, select: { oppId: true, oppType: true, status: true } });
        if (!facts) withheld++;
        students.push({ engagementId: g.id, label: `Student ${i + 1}`, service: g.service.title, consultationStage: g.status, delegated, aiConsent: !!facts, facts, proxyApplications: proxy.map((p) => p.status), studentsPageUrl: `${ctx.baseUrl}/${ctx.locale}/org/students` });
      }
      return { total: engs.length, withoutAiConsent: withheld, students };
    },
  },

  student_study_path: {
    tool: tool(
      "student_study_path",
      "For one student (engagementId from list_my_students), plan study routes: degree programs they can apply to now, programs reachable through a language course first (with estimated terms to the required TOPIK level, Pathway packages first), and programs not possible now and why. Needs the student's AI consent.",
      { engagementId: { type: "string", description: "engagementId from list_my_students" } },
      ["engagementId"],
    ),
    input: z.object({ engagementId: z.string().min(1) }),
    run: async (q: { engagementId: string }, ctx) => {
      const g = await db.agencyEngagement.findFirst({ where: { id: q.engagementId, ...delegableEngagementWhere(ctx.orgId) }, include: { candidate: { select: { id: true, userId: true, user: { select: { locale: true } } } } } });
      if (!g) return { error: "not your student" };
      if (!(await hasAiConsent(g.candidate.userId))) return { error: "this student has not consented to AI processing; open the student's study path page instead", url: `${ctx.baseUrl}/${ctx.locale}/org/students/${g.candidate.id}` };
      const p = await getCandidateProfile(g.candidate.userId);
      if (!p) return { error: "no profile" };
      const { plan } = await studyPlanFor(p, g.candidate.user.locale, ctx.locale);
      return { ...planForAi(plan, ctx.baseUrl, ctx.locale), pageUrl: `${ctx.baseUrl}/${ctx.locale}/org/students/${g.candidate.id}` };
    },
  },

  student_program_options: {
    tool: tool(
      "student_program_options",
      "For one student (engagementId from list_my_students), check open university programs with the rule engine including the agency rules (program accepts agency applications, active partnership, student delegation). Returns options with open issues (missing documents or scores) and intake dates, and counts what is excluded and why. Needs the student's AI consent.",
      {
        engagementId: { type: "string", description: "engagementId from list_my_students" },
        level: { type: ["string", "null"], enum: ["LANG", "BACHELOR", "MASTER", "PHD", null], description: "Program level, or null for all" },
      },
      ["engagementId", "level"],
    ),
    input: z.object({ engagementId: z.string().min(1), level: z.enum(["LANG", "BACHELOR", "MASTER", "PHD"]).nullable() }),
    run: async (q: { engagementId: string; level: string | null }, ctx) => {
      const g = await db.agencyEngagement.findFirst({ where: { id: q.engagementId, ...delegableEngagementWhere(ctx.orgId) }, include: { candidate: { select: { userId: true, user: { select: { locale: true } } } } } });
      if (!g) return { error: "not your student" };
      if (!(await hasAiConsent(g.candidate.userId))) return { error: "this student has not consented to AI processing; open the students page to check options without AI", url: `${ctx.baseUrl}/${ctx.locale}/org/students` };
      const p = await getCandidateProfile(g.candidate.userId);
      if (!p) return { error: "no profile" };
      const facts = toCandidateFacts(p, g.candidate.user.locale);
      const delegated = await hasDelegation(g.candidate.userId, ctx.orgId);
      const partners = await activePartnerUniversities(ctx.orgId);
      const programs = await db.universityProgram.findMany({
        where: { status: "OPEN", org: { verifyStatus: "VERIFIED" }, ...(q.level ? { level: q.level } : {}) },
        include: { org: { select: { nameKo: true, nameEn: true } } },
        take: 200,
      });
      const options: Json[] = [];
      const excluded: Record<string, number> = {};
      for (const prog of programs) {
        const v = proxyVerdict(facts, prog, partners, delegated);
        if (v.status === "INELIGIBLE") {
          for (const r of v.results.filter((r) => r.severity === "HARD" && r.passed === false)) excluded[r.code] = (excluded[r.code] ?? 0) + 1;
          continue;
        }
        if (options.length < 20) {
          options.push({
            programId: prog.id,
            university: prog.org.nameEn ?? prog.org.nameKo,
            title: prog.title,
            level: prog.level,
            intake: prog.intake,
            tuitionKrwPerSem: prog.tuitionKrwPerSem,
            minFundsUsd: prog.minFundsUsd,
            status: v.status,
            openIssues: v.results.filter((r) => r.passed !== true).map((r) => ({ rule: r.code, missingInfo: r.passed === null, ...r.params })),
          });
        }
      }
      return { delegated, options, excludedByRule: excluded, studentsPageUrl: `${ctx.baseUrl}/${ctx.locale}/org/students` };
    },
  },

  list_proxy_applications: {
    tool: tool("list_proxy_applications", "List the university applications this agency prepared for its students, with stage, conditional offers and intake.", {}, []),
    input: z.object({}),
    run: async (_: never, ctx) => {
      const apps = await db.application.findMany({ where: { submittedByAgencyId: ctx.orgId }, orderBy: { updatedAt: "desc" }, take: 100, include: { offer: true } });
      const opps = await loadOpportunityMap(apps);
      return {
        applications: apps.map((a) => {
          const o = opps.get(a.oppId);
          return {
            applicationId: a.id,
            program: o?.data.title ?? null,
            intake: o?.type === "UNIV_PROGRAM" ? o.data.intake : null,
            stage: a.status,
            studentConfirmed: !!a.studentConfirmedAt,
            conditionalOffer: a.offer ? { status: a.offer.status, minTopik: a.offer.minTopik, minIelts: a.offer.minIelts, scholarshipPct: a.offer.scholarshipPct, deadline: a.offer.deadline?.toISOString().slice(0, 10) ?? null } : null,
          };
        }),
      };
    },
  },

  search_knowledge: knowledge,
};
