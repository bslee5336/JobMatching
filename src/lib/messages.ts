import "server-only";
import { db } from "@/lib/db";
import { getMyOrg } from "@/lib/auth/org";
import type { CurrentUser } from "@/lib/auth/session";
import { canMessage } from "@/lib/domain/workflow";
import { getOpportunity } from "@/lib/opportunities";

// 1:1 메시지 스레드 = 지원 1건 또는 유학원 상담 1건. 참여자: 후보자 본인 ↔ 상대 기관 구성원.

export type ThreadKind = "app" | "eng";
export const isThreadKind = (v: string): v is ThreadKind => v === "app" || v === "eng";

export type Thread = {
  kind: ThreadKind;
  id: string;
  status: string;
  title: string;
  side: "CANDIDATE" | "ORG";
  candidateUserId: string;
  candidateName: string;
  org: { id: string; nameKo: string; nameVi: string | null; nameEn: string | null };
  open: boolean;
};

const orgSel = { select: { id: true, nameKo: true, nameVi: true, nameEn: true } } as const;

/** 사용자가 볼 수 있는 스레드만 돌려준다 */
export async function loadThread(kind: ThreadKind, id: string, user: CurrentUser): Promise<Thread | null> {
  const myOrgId = user.role === "ORG_MEMBER" ? (await getMyOrg(user.id))?.id : undefined;
  if (kind === "app") {
    const a = await db.application.findUnique({ where: { id }, include: { org: orgSel, candidate: { select: { userId: true, user: { select: { name: true } } } } } });
    if (!a) return null;
    const side = a.candidate.userId === user.id ? "CANDIDATE" : myOrgId === a.orgId && a.status !== "PENDING_STUDENT" ? "ORG" : null;
    if (!side) return null;
    const opp = await getOpportunity(a.oppType, a.oppId, false);
    return { kind, id, status: a.status, title: opp?.data.title ?? "—", side, candidateUserId: a.candidate.userId, candidateName: a.candidate.user.name, org: a.org, open: canMessage("app", a.status) };
  }
  const g = await db.agencyEngagement.findUnique({ where: { id }, include: { agency: orgSel, service: { select: { title: true } }, candidate: { select: { userId: true, user: { select: { name: true } } } } } });
  if (!g) return null;
  const side = g.candidate.userId === user.id ? "CANDIDATE" : myOrgId === g.agencyOrgId ? "ORG" : null;
  if (!side) return null;
  return { kind, id, status: g.status, title: g.service.title, side, candidateUserId: g.candidate.userId, candidateName: g.candidate.user.name, org: g.agency, open: canMessage("eng", g.status) };
}

export const threadWhere = (kind: ThreadKind, id: string) => (kind === "app" ? { applicationId: id } : { engagementId: id });
