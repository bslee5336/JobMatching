import "server-only";
import { db } from "@/lib/db";
import { deadlineInput } from "@/lib/domain/deadline";
import { ORG_OPP_TYPE, type OppTypeCode } from "@/lib/domain/catalog";
import type { OppValues } from "@/components/OpportunityForm";

/** 저장된 번역을 폼 숨은 필드(tr_ko 등)로 — 설명을 고치지 않으면 다시 번역하지 않는다 */
function trValues(tr: unknown): Record<string, string> {
  const t = (tr ?? {}) as Record<string, unknown>;
  return Object.fromEntries(["ko", "vi", "en"].filter((l) => typeof t[l] === "string").map((l) => [`tr_${l}`, t[l] as string]));
}

export function oppKindOf(orgType: string): OppTypeCode | null {
  return ORG_OPP_TYPE[orgType as keyof typeof ORG_OPP_TYPE] ?? null;
}

export type OrgOppRow = { id: string; title: string; status: string; createdAt: Date; applicants: number; closesAt: Date | null };

/** 기관이 등록한 기회 목록 + 지원자 수 */
export async function listOrgOpportunities(orgId: string, kind: OppTypeCode): Promise<OrgOppRow[]> {
  if (kind === "AGENCY_SERVICE") {
    const rows = await db.agencyService.findMany({ where: { orgId }, orderBy: { createdAt: "desc" }, include: { _count: { select: { engagements: true } } } });
    return rows.map((r) => ({ id: r.id, title: r.title, status: r.status, createdAt: r.createdAt, applicants: r._count.engagements, closesAt: null }));
  }
  const counts = new Map(
    (await db.application.groupBy({ by: ["oppId"], where: { orgId, oppType: kind }, _count: true })).map((g) => [g.oppId, g._count]),
  );
  const rows =
    kind === "JOB"
      ? await db.jobPosting.findMany({ where: { orgId }, orderBy: { createdAt: "desc" } })
      : await db.universityProgram.findMany({ where: { orgId }, orderBy: { createdAt: "desc" } });
  return rows.map((r) => ({ id: r.id, title: r.title, status: r.status, createdAt: r.createdAt, applicants: counts.get(r.id) ?? 0, closesAt: r.closesAt }));
}

const s = (v: number | string | null | undefined) => (v === null || v === undefined ? "" : String(v));

/** 수정 폼 초기값 */
export async function getOrgOpportunityValues(orgId: string, kind: OppTypeCode, id: string): Promise<OppValues | null> {
  if (kind === "JOB") {
    const j = await db.jobPosting.findFirst({ where: { id, orgId } });
    if (!j) return null;
    return {
      title: j.title,
      category: j.category,
      workCountry: j.workCountry,
      visaTypes: j.visaTypes,
      minTopik: s(j.minTopik),
      minExperienceMonths: s(j.minExperienceMonths),
      minEdu: s(j.minEdu),
      salaryMin: s(j.salaryMin),
      salaryMax: s(j.salaryMax),
      currency: j.currency,
      housing: j.housing,
      closesAt: deadlineInput(j.closesAt),
      headcount: s(j.headcount),
      region: j.region,
      description: j.description,
      descLang: j.descLang,
      ...trValues(j.translations),
    };
  }
  if (kind === "AGENCY_SERVICE") {
    const a = await db.agencyService.findFirst({ where: { id, orgId } });
    if (!a) return null;
    return {
      title: a.title,
      levels: a.levels,
      scope: a.scope,
      feeAmount: s(a.feeAmount),
      feeCurrency: a.feeCurrency,
      consultLangs: a.consultLangs,
      branches: a.branches.join(", "),
      online: a.online,
      description: a.description,
      descLang: a.descLang,
      ...trValues(a.translations),
    };
  }
  const p = await db.universityProgram.findFirst({ where: { id, orgId } });
  if (!p) return null;
  return {
    title: p.title,
    level: p.level,
    major: s(p.major),
    intake: p.intake,
    durationWeeks: s(p.durationWeeks),
    minEdu: s(p.minEdu),
    minTopik: s(p.minTopik),
    minIelts: s(p.minIelts),
    minGpa: s(p.minGpa),
    tuitionKrwPerSem: s(p.tuitionKrwPerSem),
    dormKrwPerSem: s(p.dormKrwPerSem),
    minFundsUsd: s(p.minFundsUsd),
    closesAt: deadlineInput(p.closesAt),
    headcount: s(p.headcount),
    acceptsAgencyApplications: p.acceptsAgencyApplications,
    description: p.description,
    descLang: p.descLang,
    ...trValues(p.translations),
  };
}
