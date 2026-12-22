import "server-only";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/tokens";
import type { LeadData } from "@/lib/domain/leads";

/** 운영자가 공개로 승인한 외부 공고. 지원은 원문 사이트에서 한다 */
export async function listPublicLeads(q?: string) {
  const c = q ? { contains: q, mode: "insensitive" as const } : null;
  const rows = await db.externalLead.findMany({
    where: { kind: "JOB", status: "APPROVED", url: { not: null }, AND: [{ OR: [{ closesAt: null }, { closesAt: { gte: new Date() } }] }, ...(c ? [{ OR: [{ title: c }, { region: c }, { orgName: c }] }] : [])] },
    orderBy: { reviewedAt: "desc" },
    take: 30,
    select: { id: true, title: true, orgName: true, region: true, url: true, closesAt: true, data: true },
  });
  return rows.map((r) => ({ ...r, data: r.data as LeadData }));
}

/** 운영자가 공개로 승인한 모집·채용 소식 */
export async function listPublicNews(take = 60) {
  const rows = await db.externalLead.findMany({
    where: { kind: "NEWS", status: "APPROVED", url: { not: null }, OR: [{ closesAt: null }, { closesAt: { gte: new Date() } }] },
    orderBy: [{ publishedAt: { sort: "desc", nulls: "last" } }, { reviewedAt: "desc" }],
    take,
    select: { id: true, title: true, orgName: true, url: true, closesAt: true, publishedAt: true, reviewedAt: true, firstSeenAt: true, data: true },
  });
  return rows.map((r) => ({ ...r, data: r.data as LeadData }));
}

/** 등록 요청 링크(가입 화면 ?lead=)로 연결된 항목. 기한이 지났거나 이미 연결됐으면 null */
export async function leadByToken(token: string | undefined) {
  if (!token || token.length < 20 || token.length > 100) return null;
  const l = await db.externalLead.findUnique({ where: { inviteTokenHash: hashToken(token) } });
  return l && !l.orgId && l.inviteExpiresAt && l.inviteExpiresAt > new Date() && l.status !== "DISMISSED" ? l : null;
}

export const orgTypeOfLead = (kind: string) => (kind === "UNIVERSITY" ? ("UNIVERSITY" as const) : ("COMPANY" as const));
