import "server-only";
import { openNow, publicOrgWhere } from "@/lib/publicWhere";
import { policy } from "@/lib/rules";
import { db } from "@/lib/db";
import { type OppTypeCode } from "@/lib/domain/catalog";
import { jobWhere, programWhere, serviceWhere } from "@/lib/domain/savedSearch";
import { limitsOf } from "@/lib/domain/billing";
import {
  evaluateAgencyService,
  evaluateJob,
  evaluateProgram,
  type CandidateFacts,
  type Verdict,
} from "@/lib/domain/eligibility";

const orgSelect = { select: { id: true, nameKo: true, nameVi: true, nameEn: true, country: true, region: true, verifyStatus: true, type: true, plan: true, planUntil: true } } as const;

export type OrgBrief = { id: string; nameKo: string; nameVi: string | null; nameEn: string | null; country: string; region: string; verifyStatus: string; type: string; plan: string; planUntil: Date | null };

/** PRO 요금제 기관(추천 기관): 목록 상단 노출 + 배지 */
export const isFeatured = (org: { plan: string; planUntil: Date | null }) => limitsOf(org).featured;

/** 추천 기관을 먼저, 나머지는 원래 순서 */
function featuredFirst<T extends { org: { plan: string; planUntil: Date | null } }>(rows: T[]) {
  return [...rows.filter((r) => isFeatured(r.org)), ...rows.filter((r) => !isFeatured(r.org))];
}

export function orgName(org: Pick<OrgBrief, "nameKo" | "nameVi" | "nameEn">, lang: string) {
  if (lang === "vi" && org.nameVi) return org.nameVi;
  if (lang === "en" && org.nameEn) return org.nameEn;
  return org.nameKo;
}

/** 후보자에게 공개되는 기회: 기관이 인증됐고 상태가 OPEN */

/** grad: 국내 대학 졸업생이 지원할 수 있는 D-10·E-7 공고만 */
export type JobFilters = { country?: string; category?: string; q?: string; grad?: boolean };

export async function listPublicJobs(f: JobFilters) {
  const rows = await db.jobPosting.findMany({
    where: { ...openNow(), ...jobWhere(f) },
    include: { org: orgSelect },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
  return featuredFirst(rows);
}

export async function listPublicAgencyServices(q?: string) {
  const rows = await db.agencyService.findMany({
    where: { ...publicOrgWhere, ...serviceWhere({ q }) },
    include: { org: orgSelect },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
  return featuredFirst(rows);
}

export async function listPublicPrograms(f: { level?: string; q?: string }) {
  const rows = await db.universityProgram.findMany({
    where: { ...openNow(), ...programWhere(f) },
    include: { org: orgSelect },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
  return featuredFirst(rows);
}

/** 홈: 새로 공개된 공고·과정·서비스 */
export async function latestPublicOpportunities(take: number): Promise<AnyOpportunity[]> {
  const rest = { include: { org: orgSelect }, orderBy: { publishedAt: { sort: "desc" as const, nulls: "last" as const } }, take };
  const [jobs, services, programs] = await Promise.all([
    db.jobPosting.findMany({ where: openNow(), ...rest }),
    db.agencyService.findMany({ where: publicOrgWhere, ...rest }),
    db.universityProgram.findMany({ where: openNow(), ...rest }),
  ]);
  const all: AnyOpportunity[] = [...jobs.map((data) => ({ type: "JOB" as const, data })), ...services.map((data) => ({ type: "AGENCY_SERVICE" as const, data })), ...programs.map((data) => ({ type: "UNIV_PROGRAM" as const, data }))];
  return all.sort((a, b) => (b.data.publishedAt?.getTime() ?? 0) - (a.data.publishedAt?.getTime() ?? 0)).slice(0, take);
}

/** 한 기관이 공개한 공고·서비스·과정 */
export async function listOrgPublicOpportunities(orgId: string): Promise<AnyOpportunity[]> {
  const rest = { include: { org: orgSelect }, orderBy: { createdAt: "desc" as const }, take: 60 };
  const q = { where: { ...openNow(), orgId }, ...rest };
  const [jobs, services, programs] = await Promise.all([db.jobPosting.findMany(q), db.agencyService.findMany({ where: { ...publicOrgWhere, orgId }, ...rest }), db.universityProgram.findMany(q)]);
  return [...jobs.map((data) => ({ type: "JOB" as const, data })), ...services.map((data) => ({ type: "AGENCY_SERVICE" as const, data })), ...programs.map((data) => ({ type: "UNIV_PROGRAM" as const, data }))];
}

export type PublicJob = Awaited<ReturnType<typeof listPublicJobs>>[number];
export type PublicAgencyService = Awaited<ReturnType<typeof listPublicAgencyServices>>[number];
export type PublicProgram = Awaited<ReturnType<typeof listPublicPrograms>>[number];

export type AnyOpportunity =
  | { type: "JOB"; data: PublicJob }
  | { type: "AGENCY_SERVICE"; data: PublicAgencyService }
  | { type: "UNIV_PROGRAM"; data: PublicProgram };

/** 기회 하나를 읽는다. publicOnly면 공개 상태인 것만. */
export async function getOpportunity(type: OppTypeCode, id: string, publicOnly = true): Promise<AnyOpportunity | null> {
  const where = publicOnly ? { id, ...openNow() } : { id };
  if (type === "JOB") {
    const data = await db.jobPosting.findFirst({ where, include: { org: orgSelect } });
    return data && { type, data };
  }
  if (type === "AGENCY_SERVICE") {
    const data = await db.agencyService.findFirst({ where: publicOnly ? { id, ...publicOrgWhere } : { id }, include: { org: orgSelect } });
    return data && { type, data };
  }
  const data = await db.universityProgram.findFirst({ where, include: { org: orgSelect } });
  return data && { type, data };
}

export function evaluate(c: CandidateFacts, opp: AnyOpportunity): Verdict {
  switch (opp.type) {
    case "JOB":
      return evaluateJob(c, opp.data, policy());
    case "AGENCY_SERVICE":
      return evaluateAgencyService(c, opp.data, policy());
    case "UNIV_PROGRAM":
      return evaluateProgram(c, opp.data, policy());
  }
}

/** 한국 입국(비자 절차)이 필요한 지원인지 — 상태 머신의 VISA_PROCESSING 단계 여부 */
export function needsVisa(opp: AnyOpportunity) {
  if (opp.type === "JOB") return opp.data.workCountry === "KR";
  return opp.type === "UNIV_PROGRAM";
}

export function opportunityTitle(opp: AnyOpportunity) {
  return opp.data.title;
}

/** 지원 목록에 붙일 기회 정보를 한 번에 읽는다 (공개 여부와 무관) */
export async function loadOpportunityMap(items: { oppType: OppTypeCode; oppId: string }[]) {
  const ids = (t: OppTypeCode) => [...new Set(items.filter((i) => i.oppType === t).map((i) => i.oppId))];
  const [jobs, services, programs] = await Promise.all([
    db.jobPosting.findMany({ where: { id: { in: ids("JOB") } }, include: { org: orgSelect } }),
    db.agencyService.findMany({ where: { id: { in: ids("AGENCY_SERVICE") } }, include: { org: orgSelect } }),
    db.universityProgram.findMany({ where: { id: { in: ids("UNIV_PROGRAM") } }, include: { org: orgSelect } }),
  ]);
  const map = new Map<string, AnyOpportunity>();
  for (const data of jobs) map.set(data.id, { type: "JOB", data });
  for (const data of services) map.set(data.id, { type: "AGENCY_SERVICE", data });
  for (const data of programs) map.set(data.id, { type: "UNIV_PROGRAM", data });
  return map;
}
