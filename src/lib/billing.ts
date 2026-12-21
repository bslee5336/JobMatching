import "server-only";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { feeTrigger, invoiceNumber, leadFee, limitsOf, placementFee, recruitFee, type FeeQuote } from "@/lib/domain/billing";

// 요금제 한도·수수료 원장 (서버 전용). 규칙은 lib/domain/billing.ts

type OrgPlan = { id: string; plan: string; planUntil: Date | null };

/** 게시 중(OPEN)인 공고·서비스·과정 수 */
export async function openOpportunityCount(orgId: string) {
  const where = { orgId, status: "OPEN" };
  const [a, b, c] = await Promise.all([db.jobPosting.count({ where }), db.agencyService.count({ where }), db.universityProgram.count({ where })]);
  return a + b + c;
}

/** 하나 더 게시할 수 있는지 */
export async function canOpenAnother(org: OrgPlan) {
  return (await openOpportunityCount(org.id)) < limitsOf(org).openOpportunities;
}

/** 송출기관이 관리 중인 근로자 수 (대리 등록 + 위임) */
export async function workerCount(orgId: string) {
  const [pending, delegated] = await Promise.all([
    db.proxyRegistration.count({ where: { orgId, claimedAt: null } }),
    db.consent.count({ where: { kind: `LABOR_DELEGATION:${orgId}`, revokedAt: null } }),
  ]);
  return pending + delegated;
}

export const aiToolsAllowed = (org: OrgPlan) => limitsOf(org).aiTools;

export async function adminIds() {
  return (await db.user.findMany({ where: { role: "ADMIN" }, select: { id: true } })).map((u) => u.id);
}

/** 겹치지 않는 청구서 번호 */
export async function newInvoiceNumber() {
  for (let i = 0; i < 5; i++) {
    const n = invoiceNumber();
    if (!(await db.invoice.findUnique({ where: { number: n }, select: { id: true } }))) return n;
  }
  throw new Error("invoice number collision");
}

async function record(orgId: string, source: string, q: FeeQuote) {
  if (q.amount <= 0) return;
  try {
    await db.feeCharge.create({ data: { orgId, kind: q.kind, source, amount: q.amount, currency: q.currency, basis: q.basis } });
  } catch (e) {
    // 같은 지원·상담에는 한 번만 (상태가 되돌아갔다 다시 와도 중복 없음)
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return;
    throw e;
  }
}

/** 지원 상태 전이 → 수수료 원장 (채용 확정·대학 직접 지원 등록) */
export async function chargeApplication(app: { id: string; oppType: string; oppId: string; orgId: string; submittedByAgencyId: string | null }, to: string) {
  if (app.oppType === "JOB" && feeTrigger("APP_JOB", to)) {
    const job = await db.jobPosting.findUnique({ where: { id: app.oppId }, select: { title: true, salaryMin: true, currency: true } });
    if (job) await record(app.orgId, `APP:${app.id}`, placementFee(job));
  }
  if (app.oppType === "UNIV_PROGRAM" && feeTrigger("APP_PROGRAM", to, !!app.submittedByAgencyId)) {
    const p = await db.universityProgram.findUnique({ where: { id: app.oppId }, select: { title: true, tuitionKrwPerSem: true } });
    if (p) await record(app.orgId, `APP:${app.id}`, recruitFee(p));
  }
}

/** 유학원 상담 계약 → 리드 수수료 */
export async function chargeEngagement(eng: { id: string; agencyOrgId: string; service: { title: string } }, to: string) {
  if (!feeTrigger("ENG", to)) return;
  const org = await db.organization.findUnique({ where: { id: eng.agencyOrgId }, select: { country: true } });
  if (org) await record(eng.agencyOrgId, `ENG:${eng.id}`, leadFee(eng.service, org.country));
}
