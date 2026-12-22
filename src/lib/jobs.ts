import "server-only";
import { db } from "@/lib/db";
import { notify, orgMemberIds } from "@/lib/notify";
import { meetingThread, meetingTitle } from "@/lib/meetings";
import { getCandidateProfile, toCandidateFacts } from "@/lib/candidate";
import { evaluate, type AnyOpportunity } from "@/lib/opportunities";
import { REMINDER_MS, reminderDue } from "@/lib/domain/schedule";
import { jobWhere, normalizeSearch, programWhere, publishedAfter, searchPath, serviceWhere, shouldAlert, type SearchFilters } from "@/lib/domain/savedSearch";

// 주기 작업 (chaohan-ai.timer → POST /api/jobs, 10분마다). 할 일이 없으면 곧바로 끝난다.

/** 보존 기한이 지난 상담 대화(180일)와 끝난 비밀번호 재설정 요청을 지운다 */
export async function purgeExpired(now = new Date()) {
  const [chats, resets] = await Promise.all([
    db.chatConversation.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.passwordReset.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 7 * 86400_000) } } }),
  ]);
  await db.emailChange.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 7 * 86400_000) } } });
  return chats.count + resets.count;
}

/** 확정 일정 전날 알림 (양쪽 모두) */
export async function runMeetingReminders(now = new Date()) {
  const due = await db.meeting.findMany({
    where: { status: "CONFIRMED", reminderSentAt: null, startAt: { gt: now, lte: new Date(now.getTime() + REMINDER_MS) } },
    take: 200,
  });
  let sent = 0;
  for (const m of due) {
    if (!reminderDue(m, now) || !m.startAt) continue;
    // 다른 작업이 먼저 보냈으면 건너뛴다
    const claimed = await db.meeting.updateMany({ where: { id: m.id, reminderSentAt: null }, data: { reminderSentAt: now } });
    if (claimed.count === 0) continue;
    const th = meetingThread(m);
    if (!th) continue;
    const title = await meetingTitle(m);
    const eng = th.kind === "eng" ? await db.agencyEngagement.findUnique({ where: { id: th.id }, select: { counselorId: true } }) : null;
    const orgSide = eng?.counselorId ? [eng.counselorId] : await orgMemberIds(m.orgId);
    await notify([m.candidateUserId, ...orgSide], "MEETING_REMINDER", { title: title ?? "", at: m.startAt.toISOString() }, `/messages/${th.kind}/${th.id}`);
    sent++;
  }
  return sent;
}

const publicWhere = { status: "OPEN", org: { verifyStatus: "VERIFIED" as const } };
const orgSelect = { select: { id: true, nameKo: true, nameVi: true, nameEn: true, country: true, region: true, verifyStatus: true, type: true, plan: true, planUntil: true } } as const;

/** 저장 검색 조건에 맞고 이 시각 뒤에 처음 공개된 글 */
async function newMatches(f: SearchFilters, since: Date): Promise<AnyOpportunity[]> {
  const base = { ...publicWhere, ...publishedAfter(since) };
  const take = 50;
  if (f.tab === "jobs") return (await db.jobPosting.findMany({ where: { AND: [base, jobWhere(f)] }, include: { org: orgSelect }, take })).map((data) => ({ type: "JOB" as const, data }));
  if (f.tab === "agencies") return (await db.agencyService.findMany({ where: { AND: [base, serviceWhere(f)] }, include: { org: orgSelect }, take })).map((data) => ({ type: "AGENCY_SERVICE" as const, data }));
  return (await db.universityProgram.findMany({ where: { AND: [base, programWhere(f)] }, include: { org: orgSelect }, take })).map((data) => ({ type: "UNIV_PROGRAM" as const, data }));
}

/** 저장 검색 새 글 알림 (CA-09). 후보자는 지원할 수 없는(HARD 불충족) 글을 세지 않는다 */
export async function runSavedSearchAlerts(now = new Date()) {
  const searches = await db.savedSearch.findMany({ where: { alert: true, user: { status: "ACTIVE" } }, include: { user: { select: { id: true, role: true, locale: true } } }, take: 2000 });
  const facts = new Map<string, ReturnType<typeof toCandidateFacts> | null>();
  let sent = 0;
  for (const s of searches) {
    const f = normalizeSearch({ ...(s.params as object), tab: s.tab });
    let items = await newMatches(f, s.lastCheckedAt);
    if (s.user.role === "CANDIDATE") {
      if (!facts.has(s.user.id)) {
        const p = await getCandidateProfile(s.user.id);
        facts.set(s.user.id, p ? toCandidateFacts(p, s.user.locale) : null);
      }
      const c = facts.get(s.user.id);
      if (c) items = items.filter((o) => evaluate(c, o).status !== "INELIGIBLE");
    }
    if (items.length === 0) {
      await db.savedSearch.update({ where: { id: s.id }, data: { lastCheckedAt: now } });
      continue;
    }
    // 12시간 안에 이미 알렸으면 새 글을 모아 두었다가 다음에 한 번에 알린다
    if (!shouldAlert(items.length, s.lastNotifiedAt, now)) continue;
    await notify([s.user.id], "SAVED_SEARCH_NEW", { title: s.label, n: items.length }, searchPath(f));
    await db.savedSearch.update({ where: { id: s.id }, data: { lastCheckedAt: now, lastNotifiedAt: now } });
    sent++;
  }
  return sent;
}
