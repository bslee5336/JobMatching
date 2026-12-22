import "server-only";
import { openNow, publicOrgWhere } from "@/lib/publicWhere";
import { db } from "@/lib/db";
import { CLOSING_SOON_DAYS, daysLeft } from "@/lib/domain/deadline";
import { OPP_SLUG } from "@/lib/domain/catalog";
import { setOppStatus } from "@/lib/moderation";
import { pruneRateLimits } from "@/lib/ratelimit";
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
  // 접속 IP가 든 요청 제한 기록은 하루 뒤 지운다 (개인정보처리방침)
  await pruneRateLimits();
  await db.feedback.deleteMany({ where: { status: "DONE", updatedAt: { lt: new Date(now.getTime() - 365 * 86400_000) } } });
  await db.inquiry.deleteMany({ where: { status: "CLOSED", updatedAt: { lt: new Date(now.getTime() - 365 * 86400_000) } } });
  await db.loginChallenge.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.emailChange.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 7 * 86400_000) } } });
  return chats.count + resets.count;
}

/** 마감일이 지난 공고·과정을 닫고 기관에 알린다 */
export async function closeExpired(now = new Date()) {
  const q = { where: { status: "OPEN", closesAt: { lt: now } }, select: { id: true, orgId: true, title: true }, take: 200 };
  let n = 0;
  for (const [kind, rows] of [["JOB", await db.jobPosting.findMany(q)], ["UNIV_PROGRAM", await db.universityProgram.findMany(q)]] as const) {
    for (const r of rows) {
      if (!(await setOppStatus(kind, r.id, "CLOSED", ["OPEN"]))) continue;
      await notify(await orgMemberIds(r.orgId), "OPP_CLOSED", { title: r.title }, "/org/opportunities");
      n++;
    }
  }
  return n;
}

/** 찜한 글이 곧 마감되면 한 번 알린다 (이미 지원한 글은 빼고) */
export async function remindClosing(now = new Date()) {
  const until = new Date(now.getTime() + CLOSING_SOON_DAYS * 86400_000);
  const q = { where: { AND: [openNow(now), { closesAt: { lte: until } }] }, select: { id: true, title: true, closesAt: true } };
  let n = 0;
  for (const [kind, rows] of [["JOB", await db.jobPosting.findMany(q)], ["UNIV_PROGRAM", await db.universityProgram.findMany(q)]] as const) {
    for (const r of rows) {
      const marks = await db.bookmark.findMany({ where: { oppType: kind, oppId: r.id, remindedAt: null, user: { status: "ACTIVE" } }, select: { id: true, userId: true } });
      for (const b of marks) {
        const claimed = await db.bookmark.updateMany({ where: { id: b.id, remindedAt: null }, data: { remindedAt: now } });
        if (claimed.count === 0 || (await db.application.findFirst({ where: { oppType: kind, oppId: r.id, candidate: { userId: b.userId } }, select: { id: true } }))) continue;
        await notify([b.userId], "BOOKMARK_CLOSING", { title: r.title, n: Math.max(0, daysLeft(r.closesAt!, now)) }, `/opportunities/${OPP_SLUG[kind]}/${r.id}`);
        n++;
      }
    }
  }
  return n;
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

const orgSelect = { select: { id: true, nameKo: true, nameVi: true, nameEn: true, country: true, region: true, verifyStatus: true, type: true, plan: true, planUntil: true } } as const;

/** 저장 검색 조건에 맞고 이 시각 뒤에 처음 공개된 글 */
async function newMatches(f: SearchFilters, since: Date): Promise<AnyOpportunity[]> {
  const service = { ...publicOrgWhere, ...publishedAfter(since) };
  const base = { ...openNow(), ...publishedAfter(since) };
  const take = 50;
  if (f.tab === "jobs") return (await db.jobPosting.findMany({ where: { AND: [base, jobWhere(f)] }, include: { org: orgSelect }, take })).map((data) => ({ type: "JOB" as const, data }));
  if (f.tab === "agencies") return (await db.agencyService.findMany({ where: { AND: [service, serviceWhere(f)] }, include: { org: orgSelect }, take })).map((data) => ({ type: "AGENCY_SERVICE" as const, data }));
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
