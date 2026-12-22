import "server-only";
import { db } from "@/lib/db";
import type { Thread, ThreadKind } from "@/lib/messages";
import { orgMemberIds } from "@/lib/notify";

// 면접·상담 일정 (CO-06, SA-03). 스레드(지원 1건·상담 1건)마다 일정을 잡는다 — 권한은 loadThread로 확인한다.

export const meetingWhere = (kind: ThreadKind, id: string) => (kind === "app" ? { applicationId: id } : { engagementId: id });
export const meetingThread = (m: { applicationId: string | null; engagementId: string | null }): { kind: ThreadKind; id: string } | null =>
  m.applicationId ? { kind: "app", id: m.applicationId } : m.engagementId ? { kind: "eng", id: m.engagementId } : null;

export async function listMeetings(kind: ThreadKind, id: string) {
  return db.meeting.findMany({ where: meetingWhere(kind, id), orderBy: { createdAt: "desc" }, take: 10 });
}

/** 기관 쪽 받는 사람: 유학원 상담은 담당 상담사가 있으면 그 사람, 없으면 구성원 전원 */
export async function orgRecipients(t: Pick<Thread, "kind" | "id" | "org">) {
  if (t.kind === "eng") {
    const g = await db.agencyEngagement.findUnique({ where: { id: t.id }, select: { counselorId: true } });
    if (g?.counselorId) return [g.counselorId];
  }
  return orgMemberIds(t.org.id);
}

/** 다가오는 확정 일정 (대시보드) */
export async function upcomingMeetings(where: { candidateUserId: string } | { orgId: string }, now = new Date()) {
  return db.meeting.findMany({
    where: { ...where, status: { in: ["CONFIRMED", "PROPOSED"] }, OR: [{ status: "PROPOSED" }, { startAt: { gt: now } }] },
    orderBy: [{ startAt: "asc" }, { createdAt: "desc" }],
    take: 5,
  });
}

/** 일정이 걸린 지원·상담의 제목 */
export async function meetingTitle(m: { applicationId: string | null; engagementId: string | null }) {
  if (m.engagementId) return (await db.agencyEngagement.findUnique({ where: { id: m.engagementId }, select: { service: { select: { title: true } } } }))?.service.title ?? "";
  if (!m.applicationId) return "";
  const a = await db.application.findUnique({ where: { id: m.applicationId }, select: { oppType: true, oppId: true } });
  if (!a) return "";
  const q = { where: { id: a.oppId }, select: { title: true } };
  const r = a.oppType === "JOB" ? await db.jobPosting.findUnique(q) : a.oppType === "UNIV_PROGRAM" ? await db.universityProgram.findUnique(q) : await db.agencyService.findUnique(q);
  return r?.title ?? "";
}
