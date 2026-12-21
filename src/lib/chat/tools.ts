import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { db } from "@/lib/db";
import { adminIds } from "@/lib/billing";
import { notify } from "@/lib/notify";
import { planForAi, studyPlanFor } from "@/lib/studyPath";
import { getCandidateProfile } from "@/lib/candidate";
import { evaluate, getOpportunity, loadOpportunityMap, orgName, type AnyOpportunity } from "@/lib/opportunities";
import { latestMatches, toMatchInput, toOppInput } from "@/lib/matching/engine";
import { oppSummary, toAiFacts, type Reason } from "@/lib/matching/features";
import { OPP_SLUG, OPP_TYPES } from "@/lib/domain/catalog";

// 상담 챗봇 도구 (docs/04 §4.2)
// - 모든 도구는 로그인 사용자 권한으로만 실행한다. 사용자·기관 id는 서버가 주입하고 모델은 지정할 수 없다.
// - 쓰기 작업은 하지 않는다. 지원서는 초안만 만들고, 제출은 사용자가 화면에서 한다.

/** candidateId는 후보자 상담, orgId는 기관·유학원 도우미에서만 채워진다 */
export type ToolContext = { userId: string; candidateId: string; orgId: string; locale: "ko" | "vi" | "en"; conversationId: string; baseUrl: string };

type Json = Record<string, unknown>;
export type ToolDef = { tool: Anthropic.Beta.BetaTool; input: z.ZodType; run: (input: never, ctx: ToolContext) => Promise<Json | Json[]> };

const oppTypeSchema = z.enum(OPP_TYPES);

export const tool = (name: string, description: string, properties: Json, required: string[]): Anthropic.Beta.BetaTool => ({
  name,
  description,
  strict: true,
  eager_input_streaming: true,
  input_schema: { type: "object", properties, required, additionalProperties: false },
});

const oppLink = (ctx: ToolContext, o: AnyOpportunity) => `${ctx.baseUrl}/${ctx.locale}/opportunities/${OPP_SLUG[o.type]}/${o.data.id}`;

async function candidateInput(ctx: ToolContext) {
  const p = await getCandidateProfile(ctx.userId);
  if (!p) throw new Error("no profile");
  return { profile: p, input: toMatchInput(p, ctx.locale) };
}

const publicWhere = { status: "OPEN", org: { verifyStatus: "VERIFIED" as const } };
const orgSelect = { select: { id: true, nameKo: true, nameVi: true, nameEn: true, country: true, region: true, verifyStatus: true, type: true, plan: true, planUntil: true } } as const;

export const TOOLS: Record<string, ToolDef> = {
  get_my_profile: {
    tool: tool("get_my_profile", "Read the signed-in candidate's profile fields used for matching (education, experience, skills, language scores, goals, preferences) and how complete it is.", {}, []),
    input: z.object({}),
    run: async (_: never, ctx) => {
      const { profile, input } = await candidateInput(ctx);
      return { ...toAiFacts(input), completenessPercent: profile.completeness, profileUrl: `${ctx.baseUrl}/${ctx.locale}/profile` };
    },
  },

  search_opportunities: {
    tool: tool(
      "search_opportunities",
      "Search open opportunities (jobs, study-agency services, university programs) and check the candidate's eligibility for each with the rule engine. Ineligible options are excluded and only counted.",
      {
        type: { type: "string", enum: ["ANY", ...OPP_TYPES], description: "Kind of opportunity" },
        keyword: { type: ["string", "null"], description: "Words to look for in the title or description, or null" },
        workCountry: { type: ["string", "null"], enum: ["KR", "VN", null], description: "For jobs: KR or VN, or null" },
      },
      ["type", "keyword", "workCountry"],
    ),
    input: z.object({ type: z.enum(["ANY", ...OPP_TYPES]), keyword: z.string().max(100).nullable(), workCountry: z.enum(["KR", "VN"]).nullable() }),
    run: async (q: { type: string; keyword: string | null; workCountry: "KR" | "VN" | null }, ctx) => {
      const { input } = await candidateInput(ctx);
      const kw = q.keyword?.trim();
      const text = kw ? { OR: [{ title: { contains: kw, mode: "insensitive" as const } }, { description: { contains: kw, mode: "insensitive" as const } }] } : {};
      const want = (t: string) => q.type === "ANY" || q.type === t;
      const [jobs, services, programs] = await Promise.all([
        want("JOB") ? db.jobPosting.findMany({ where: { ...publicWhere, ...text, ...(q.workCountry ? { workCountry: q.workCountry } : {}) }, include: { org: orgSelect }, take: 100 }) : [],
        want("AGENCY_SERVICE") ? db.agencyService.findMany({ where: { ...publicWhere, ...text }, include: { org: orgSelect }, take: 100 }) : [],
        want("UNIV_PROGRAM") ? db.universityProgram.findMany({ where: { ...publicWhere, ...text }, include: { org: orgSelect }, take: 100 }) : [],
      ]);
      const all: AnyOpportunity[] = [
        ...jobs.map((data) => ({ type: "JOB" as const, data })),
        ...services.map((data) => ({ type: "AGENCY_SERVICE" as const, data })),
        ...programs.map((data) => ({ type: "UNIV_PROGRAM" as const, data })),
      ];
      let ineligible = 0;
      const results = [];
      for (const o of all) {
        const v = evaluate(input, o);
        if (v.status === "INELIGIBLE") {
          ineligible++;
          continue;
        }
        results.push({ ...oppSummary(toOppInput(o)), org: orgName(o.data.org, ctx.locale), eligibility: v.status, openIssues: v.results.filter((r) => r.passed !== true).map((r) => r.code), url: oppLink(ctx, o) });
      }
      results.sort((a, b) => (a.eligibility === b.eligibility ? 0 : a.eligibility === "ELIGIBLE" ? -1 : 1));
      return { results: results.slice(0, 8), totalEligibleOrNeedsAction: results.length, excludedIneligible: ineligible };
    },
  },

  check_eligibility: {
    tool: tool(
      "check_eligibility",
      "Run the rule engine for one opportunity. Returns ELIGIBLE, NEEDS_ACTION or INELIGIBLE with each rule's result. The rule engine's verdict is final.",
      { type: { type: "string", enum: [...OPP_TYPES] }, id: { type: "string", description: "Opportunity id from search results" } },
      ["type", "id"],
    ),
    input: z.object({ type: oppTypeSchema, id: z.string().max(40) }),
    run: async (q: { type: (typeof OPP_TYPES)[number]; id: string }, ctx) => {
      const opp = await getOpportunity(q.type, q.id, true);
      if (!opp) return { error: "not found or not open" };
      const { input } = await candidateInput(ctx);
      const v = evaluate(input, opp);
      return { title: opp.data.title, org: orgName(opp.data.org, ctx.locale), status: v.status, rules: v.results, url: oppLink(ctx, opp) };
    },
  },

  explain_match: {
    tool: tool("explain_match", "Read the candidate's latest saved AI matches with their verified reasons and gaps.", {}, []),
    input: z.object({}),
    run: async (_: never, ctx) => {
      const { matches, run } = await latestMatches({ direction: "TO_CANDIDATE", candidateId: ctx.candidateId });
      const opps = await loadOpportunityMap(matches);
      return {
        calculatedAt: run?.finishedAt ?? null,
        matches: matches.slice(0, 6).flatMap((m) => {
          const o = opps.get(m.oppId);
          if (!o) return [];
          return [{ title: o.data.title, org: orgName(o.data.org, ctx.locale), score: m.score, source: m.source, eligibility: m.ruleStatus, reasons: (m.reasons as Reason[]).map((r) => r[ctx.locale]), gaps: m.gaps, url: oppLink(ctx, o) }];
        }),
        matchesUrl: `${ctx.baseUrl}/${ctx.locale}/matches`,
      };
    },
  },

  get_application_status: {
    tool: tool("get_application_status", "List the candidate's applications and agency consultation requests with their current status.", {}, []),
    input: z.object({}),
    run: async (_: never, ctx) => {
      const [apps, engagements] = await Promise.all([
        db.application.findMany({ where: { candidateId: ctx.candidateId }, orderBy: { updatedAt: "desc" }, take: 20 }),
        db.agencyEngagement.findMany({ where: { candidateId: ctx.candidateId }, orderBy: { updatedAt: "desc" }, take: 20, include: { service: { select: { title: true } } } }),
      ]);
      const opps = await loadOpportunityMap(apps);
      return {
        applications: apps.map((a) => ({ title: opps.get(a.oppId)?.data.title ?? a.oppId, type: a.oppType, status: a.status, updatedAt: a.updatedAt })),
        agencyRequests: engagements.map((e) => ({ title: e.service.title, status: e.status, updatedAt: e.updatedAt })),
        url: `${ctx.baseUrl}/${ctx.locale}/my/applications`,
      };
    },
  },

  search_knowledge: {
    tool: tool(
      "search_knowledge",
      "Search the platform's official guides about visas (D-4, D-2, E-7, E-9/EPS, D-10), TOPIK, study and work procedures, fees and broker warnings. Use it before answering any visa, legal or procedure question, and cite the sourceUrl.",
      { query: { type: "string", description: "Short search words, e.g. 'D-4 visa documents'" } },
      ["query"],
    ),
    input: z.object({ query: z.string().min(1).max(200) }),
    run: async (q: { query: string }, ctx) => {
      const { results } = await searchKnowledge(q.query, ctx.locale);
      // 플랫폼 안 안내는 상대 경로로 저장돼 있으므로 절대 주소로 바꾼다
      return { results: results.map((r) => ({ ...r, sourceUrl: r.sourceUrl.startsWith("/") ? `${ctx.baseUrl}/${ctx.locale}${r.sourceUrl}` : r.sourceUrl })) };
    },
  },

  draft_application: {
    tool: tool(
      "draft_application",
      "Collect what is needed to draft a short application message for one opportunity. Returns the opportunity, the candidate's matching facts and the page where the candidate reviews and submits it themselves. This tool does not submit anything.",
      { type: { type: "string", enum: [...OPP_TYPES] }, id: { type: "string" } },
      ["type", "id"],
    ),
    input: z.object({ type: oppTypeSchema, id: z.string().max(40) }),
    run: async (q: { type: (typeof OPP_TYPES)[number]; id: string }, ctx) => {
      const opp = await getOpportunity(q.type, q.id, true);
      if (!opp) return { error: "not found or not open" };
      const { input } = await candidateInput(ctx);
      const v = evaluate(input, opp);
      if (v.status === "INELIGIBLE") return { error: "ineligible", rules: v.results.filter((r) => r.passed === false) };
      return { opportunity: oppSummary(toOppInput(opp)), candidate: toAiFacts(input), eligibility: v.status, submitUrl: oppLink(ctx, opp), note: "The candidate pastes the draft into the form on submitUrl and submits it." };
    },
  },

  plan_study_path: {
    tool: tool(
      "plan_study_path",
      "Plan study routes to Korean degree programs for the signed-in candidate: programs they can apply to now, programs reachable through a Korean language course first (with estimated terms to the required TOPIK level), and programs not possible now and why. Uses the rule engine and open programs only.",
      {},
      [],
    ),
    input: z.object({}),
    run: async (_: never, ctx) => {
      const p = await getCandidateProfile(ctx.userId);
      if (!p) return { error: "no candidate profile" };
      const { plan } = await studyPlanFor(p, ctx.locale, ctx.locale);
      return { ...planForAi(plan, ctx.baseUrl, ctx.locale), pageUrl: `${ctx.baseUrl}/${ctx.locale}/study-path` };
    },
  },

  escalate_to_human: {
    tool: tool("escalate_to_human", "Ask platform staff to review this conversation, for example for legal or visa questions without a guide, suspected broker fraud, complaints, or when the candidate asks for a person.", { reason: { type: "string" } }, ["reason"]),
    input: z.object({ reason: z.string().max(500) }),
    run: async (q: { reason: string }, ctx) => {
      await db.chatConversation.update({ where: { id: ctx.conversationId }, data: { escalated: true } });
      await db.auditLog.create({ data: { actorId: ctx.userId, action: "CHAT_ESCALATED", target: `ChatConversation:${ctx.conversationId}`, meta: { reason: q.reason } } });
      await notify(await adminIds(), "CHAT_ESCALATED", { title: q.reason.slice(0, 120) }, `/admin/conversations/${ctx.conversationId}`);
      return { ok: true, message: "Staff will review this conversation." };
    },
  },
};

export const TOOL_LIST = Object.values(TOOLS).map((t) => t.tool);

/** 안내 문서 검색: 단어별 일치 수로 순위 (사용자 언어 우선, 없으면 다른 언어) */
export async function searchKnowledge(query: string, locale: string) {
  const words = query
    .toLowerCase()
    .split(/[\s,.;:?!()]+/)
    .filter((w) => w.length >= 2)
    .slice(0, 8);
  if (!words.length) return { results: [] };
  const rows = await db.knowledgeArticle.findMany({
    where: { active: true, OR: words.flatMap((w) => [{ title: { contains: w, mode: "insensitive" as const } }, { body: { contains: w, mode: "insensitive" as const } }, { tags: { has: w } }]) },
    take: 50,
  });
  const scored = rows
    .map((r) => {
      const hay = `${r.title} ${r.body} ${r.tags.join(" ")}`.toLowerCase();
      return { r, s: words.filter((w) => hay.includes(w)).length + (r.locale === locale ? 0.5 : 0) };
    })
    .sort((a, b) => b.s - a.s);
  const seen = new Set<string>();
  const results = [];
  for (const { r } of scored) {
    if (seen.has(r.slug)) continue;
    seen.add(r.slug);
    const best = rows.find((x) => x.slug === r.slug && x.locale === locale) ?? r;
    results.push({ title: best.title, body: best.body, sourceUrl: best.sourceUrl, updatedAt: best.updatedAt, language: best.locale });
    if (results.length >= 3) break;
  }
  return { results };
}

