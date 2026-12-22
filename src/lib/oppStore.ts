import "server-only";
import { db } from "@/lib/db";
import { canOpenAnother } from "@/lib/billing";
import { ORG_OPP_TYPE } from "@/lib/domain/catalog";
import { isPast } from "@/lib/domain/deadline";
import type { ParsedOpp } from "@/lib/domain/oppInput";
import { afterOppChange } from "@/lib/matching/live";
import { loadOppRow, screenForPublish, setOppStatus } from "@/lib/moderation";
import { policy } from "@/lib/rules";

/** 새 글은 임시 저장으로 만들고, id가 있으면 우리 기관 글만 고친다. 고칠 수 없으면 null */
export async function storeOpportunity(p: ParsedOpp, orgId: string, id: string | null, translations: Record<string, string>) {
  const where = { id: id ?? "", orgId, status: { not: "REMOVED" } };
  const add = { orgId, status: "DRAFT", translations };
  if (p.kind === "JOB") {
    if (!id) return (await db.jobPosting.create({ data: { ...p.data, ...add } })).id;
    return (await db.jobPosting.updateMany({ where, data: { ...p.data, translations } })).count ? id : null;
  }
  if (p.kind === "AGENCY_SERVICE") {
    if (!id) return (await db.agencyService.create({ data: { ...p.data, ...add } })).id;
    return (await db.agencyService.updateMany({ where, data: { ...p.data, translations } })).count ? id : null;
  }
  if (!id) return (await db.universityProgram.create({ data: { ...p.data, ...add } })).id;
  return (await db.universityProgram.updateMany({ where, data: { ...p.data, translations } })).count ? id : null;
}

type Org = { id: string; type: string; verifyStatus: string; plan: string; planUntil: Date | null };

/**
 * 상태 바꾸기. 게시는 인증된 기관만, 요금제 한도 안에서, 게시 전 심사(AD-02)를 거친다.
 * REVIEW(심사 중)에서는 고친 뒤 다시 게시하거나 내릴 수만 있고, REMOVED(운영자 삭제)는 바꿀 수 없다.
 * 바뀐 상태를 돌려주고, 바꿀 수 없으면 null
 */
export async function changeOppStatus(org: Org, actorId: string, id: string, status: "OPEN" | "CLOSED" | "DRAFT"): Promise<string | null> {
  const kind = ORG_OPP_TYPE[org.type as keyof typeof ORG_OPP_TYPE];
  if (!kind || (status === "OPEN" && org.verifyStatus !== "VERIFIED")) return null;
  const current = await loadOppRow(kind, id);
  if (!current || current.orgId !== org.id || current.status === "REMOVED") return null;
  const opening = status === "OPEN" && current.status !== "OPEN";
  // 요금제 한도: 이미 게시 중인 것을 다시 게시하는 경우는 세지 않는다
  if (opening && !(await canOpenAnother(org))) return null;
  if (status === "OPEN") {
    // 마감일이 지난 글은 날짜를 고친 뒤에만 다시 연다
    if (isPast(current.closesAt)) return null;
    // 게시 직전에 금지 비자 규칙을 한 번 더 확인 (과거 데이터 방어)
    if (kind === "JOB") {
      const job = await db.jobPosting.findUnique({ where: { id }, select: { workCountry: true, visaTypes: true } });
      if (!job || (job.workCountry === "KR" && (job.visaTypes.length === 0 || job.visaTypes.some((v) => policy().forbiddenVisas.includes(v))))) return null;
    }
  }
  const next = opening ? await screenForPublish(kind, id) : status;
  const moved = await setOppStatus(kind, id, next, [current.status]);
  if (!moved) return null;
  if (next === "OPEN" && opening) afterOppChange(kind, id, true);
  await db.auditLog.create({ data: { actorId, action: `OPP_${next}`, target: `${kind}:${id}` } });
  return next;
}
