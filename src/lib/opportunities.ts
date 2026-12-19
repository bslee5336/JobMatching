import "server-only";
import { db } from "@/lib/db";
import type { OppTypeCode } from "@/lib/domain/catalog";
import {
  evaluateAgencyService,
  evaluateJob,
  evaluateProgram,
  type CandidateFacts,
  type Verdict,
} from "@/lib/domain/eligibility";

const orgSelect = { select: { id: true, nameKo: true, nameVi: true, nameEn: true, country: true, region: true, verifyStatus: true, type: true } } as const;

export type OrgBrief = { id: string; nameKo: string; nameVi: string | null; nameEn: string | null; country: string; region: string; verifyStatus: string; type: string };

export function orgName(org: Pick<OrgBrief, "nameKo" | "nameVi" | "nameEn">, lang: string) {
  if (lang === "vi" && org.nameVi) return org.nameVi;
  if (lang === "en" && org.nameEn) return org.nameEn;
  return org.nameKo;
}

/** 후보자에게 공개되는 기회: 기관이 인증됐고 상태가 OPEN */
const publicWhere = { status: "OPEN", org: { verifyStatus: "VERIFIED" as const } };

export type JobFilters = { country?: string; category?: string; q?: string };

export async function listPublicJobs(f: JobFilters) {
  return db.jobPosting.findMany({
    where: {
      ...publicWhere,
      ...(f.country ? { workCountry: f.country } : {}),
      ...(f.category ? { category: f.category } : {}),
      ...(f.q ? { OR: [{ title: { contains: f.q, mode: "insensitive" } }, { region: { contains: f.q, mode: "insensitive" } }] } : {}),
    },
    include: { org: orgSelect },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
}

export async function listPublicAgencyServices(q?: string) {
  return db.agencyService.findMany({
    where: { ...publicWhere, ...(q ? { title: { contains: q, mode: "insensitive" } } : {}) },
    include: { org: orgSelect },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
}

export async function listPublicPrograms(f: { level?: string; q?: string }) {
  return db.universityProgram.findMany({
    where: {
      ...publicWhere,
      ...(f.level ? { level: f.level } : {}),
      ...(f.q ? { OR: [{ title: { contains: f.q, mode: "insensitive" } }, { major: { contains: f.q, mode: "insensitive" } }] } : {}),
    },
    include: { org: orgSelect },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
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
  const where = publicOnly ? { id, ...publicWhere } : { id };
  if (type === "JOB") {
    const data = await db.jobPosting.findFirst({ where, include: { org: orgSelect } });
    return data && { type, data };
  }
  if (type === "AGENCY_SERVICE") {
    const data = await db.agencyService.findFirst({ where, include: { org: orgSelect } });
    return data && { type, data };
  }
  const data = await db.universityProgram.findFirst({ where, include: { org: orgSelect } });
  return data && { type, data };
}

export function evaluate(c: CandidateFacts, opp: AnyOpportunity): Verdict {
  switch (opp.type) {
    case "JOB":
      return evaluateJob(c, opp.data);
    case "AGENCY_SERVICE":
      return evaluateAgencyService(c, opp.data);
    case "UNIV_PROGRAM":
      return evaluateProgram(c, opp.data);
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
