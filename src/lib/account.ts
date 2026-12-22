import "server-only";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/auth/session";
import { getMyOrg, orgRole } from "@/lib/auth/org";
import { adminIds } from "@/lib/billing";
import { removeDocumentFile } from "@/lib/documents";
import { removeVideoFile } from "@/lib/video";
import { LABOR_PREFIX } from "@/lib/labor";
import { notify, orgMemberIds } from "@/lib/notify";
import { mailConfigured, sendMail } from "@/lib/notify/mail";
import { appUrl, hashToken, newToken } from "@/lib/tokens";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { RESET_LINK_MS, RESET_QUEUE_MS, deletedEmail, leaveBlock } from "@/lib/domain/account";

// 계정 관리 (Phase 8): 비밀번호 재설정 요청, 내 데이터 내려받기, 탈퇴

/** 진행 중으로 보는 지원·상담 상태 */
const ACTIVE_APP = ["SUBMITTED", "SCREENING", "INTERVIEW", "OFFERED", "ACCEPTED", "VISA_PROCESSING"];
const ACTIVE_ENG = ["REQUESTED", "ACCEPTED", "CONSULTING", "CONTRACTED", "IN_PROGRESS"];

/**
 * 재설정 요청 처리. 계정이 없거나 쓸 수 없는 상태면 아무 일도 하지 않는다 (화면 응답은 항상 같다).
 * 메일을 보낼 수 없으면 운영자 확인 대기로 남긴다. 운영자 계정은 메일로만 재설정한다.
 */
export async function startPasswordReset(email: string) {
  const user = await db.user.findUnique({ where: { email }, select: { id: true, name: true, email: true, role: true, status: true, locale: true } });
  if (!user || user.status !== "ACTIVE") return;
  if (mailConfigured()) {
    const token = newToken();
    const row = await db.passwordReset.create({ data: { userId: user.id, via: "MAIL", tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_LINK_MS) } });
    const d = (await getDictionary(user.locale)).account;
    try {
      await sendMail(user.email, d.mailSubject, fill(d.mailBody, { name: user.name, link: `${appUrl()}/${user.locale}/reset?t=${token}` }));
      return;
    } catch (e) {
      console.error("[account] reset mail failed", e instanceof Error ? e.message : e);
      await db.passwordReset.delete({ where: { id: row.id } });
    }
  }
  if (user.role === "ADMIN") return;
  const waiting = await db.passwordReset.findFirst({ where: { userId: user.id, via: "ADMIN", usedAt: null, tokenHash: null, expiresAt: { gt: new Date() } }, select: { id: true } });
  if (waiting) return;
  await db.passwordReset.create({ data: { userId: user.id, via: "ADMIN", expiresAt: new Date(Date.now() + RESET_QUEUE_MS) } });
  await notify(await adminIds(), "RESET_QUEUE", { title: user.name }, "/admin/accounts");
}

/** 내 데이터 내려받기 (JSON). 비밀번호 해시·링크 토큰·저장 파일 이름은 넣지 않는다 */
export async function exportUserData(userId: string) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true, email: true, name: true, role: true, locale: true, createdAt: true, emailNotify: true,
      consents: { select: { kind: true, version: true, grantedAt: true, revokedAt: true } },
      memberships: { select: { role: true, createdAt: true, org: { select: { nameKo: true, nameVi: true, nameEn: true, type: true } } } },
      messages: { select: { attachment: { select: { title: true, mime: true, size: true } }, body: true, createdAt: true, applicationId: true, engagementId: true }, orderBy: { createdAt: "asc" } },
      notifications: { select: { kind: true, params: true, createdAt: true, readAt: true }, orderBy: { createdAt: "asc" } },
      chats: { select: { title: true, createdAt: true, rating: true, messages: { select: { role: true, text: true, createdAt: true }, orderBy: { seq: "asc" } } } },
      savedSearches: { select: { tab: true, label: true, params: true, alert: true, createdAt: true } },
      bookmarks: { select: { oppType: true, oppId: true, createdAt: true } },
      feedback: { select: { kind: true, message: true, path: true, status: true, reply: true, createdAt: true } },
      reports: { select: { targetType: true, reason: true, detail: true, status: true, createdAt: true } },
      sessions: { select: { userAgent: true, createdAt: true, expiresAt: true } },
    },
  });
  const candidate = await db.candidateProfile.findUnique({
    where: { userId },
    omit: { videoFile: true },
    include: {
      jobPreference: true,
      studyPreference: true,
      languageScores: true,
      documents: { select: { kind: true, title: true, mime: true, size: true, status: true, shareWithOrgs: true, reviewNote: true, createdAt: true } },
      transcript: { select: { lang: true, segments: true, translations: true, summary: true, createdAt: true } },
      applications: { select: { id: true, oppType: true, oppId: true, status: true, message: true, submittedAt: true, createdAt: true, events: { select: { from: true, to: true, at: true } }, org: { select: { nameKo: true } } } },
      engagements: { select: { id: true, status: true, message: true, createdAt: true, agency: { select: { nameKo: true } }, service: { select: { title: true } } } },
      invitations: { select: { oppType: true, oppId: true, message: true, status: true, createdAt: true, org: { select: { nameKo: true } } } },
      matches: { where: { direction: "TO_CANDIDATE" }, select: { oppType: true, oppId: true, score: true, reasons: true, gaps: true, feedback: true, createdAt: true } },
      extractions: { select: { source: true, output: true, status: true, createdAt: true } },
      reviews: { select: { rating: true, comment: true, createdAt: true } },
      guardians: { select: { guardianName: true, relation: true, guardianEmail: true, status: true, createdAt: true, decidedAt: true } },
      levelTests: { select: { status: true, correct: true, level: true, startedAt: true, finishedAt: true } },
    },
  });
  const meetings = await db.meeting.findMany({ where: { candidateUserId: userId }, select: { slots: true, startAt: true, durationMin: true, mode: true, location: true, note: true, status: true, responseNote: true, createdAt: true } });
  return { exportedAt: new Date().toISOString(), user, candidate, meetings };
}

/** 기관 구성원의 탈퇴를 막는 이유 */
export async function orgLeaveBlock(userId: string) {
  const org = await getMyOrg(userId);
  if (!org) return null;
  const role = (await orgRole(userId, org.id)) ?? "MEMBER";
  const [members, apps, engs, unpaid, deployments, delegations] = await Promise.all([
    db.orgMember.count({ where: { orgId: org.id } }),
    db.application.count({ where: { orgId: org.id, status: { in: ACTIVE_APP } } }),
    db.agencyEngagement.count({ where: { agencyOrgId: org.id, status: { in: ACTIVE_ENG } } }),
    db.invoice.count({ where: { orgId: org.id, status: "ISSUED" } }),
    db.deployment.count({ where: { agentOrgId: org.id, status: "IN_PROGRESS" } }),
    db.consent.count({ where: { kind: `${LABOR_PREFIX}${org.id}`, revokedAt: null } }),
  ]);
  return leaveBlock({ role, otherMembers: members - 1, activeApplications: apps, activeEngagements: engs, unpaid, activeDeployments: deployments + delegations });
}

/**
 * 탈퇴. 후보자 자료(프로필·서류·영상·지원·상담·메시지)는 바로 지우고, 감사 기록이 가리키는 User 행은
 * 이름·이메일·비밀번호를 지운 채로 남긴다. 청구서·수수료 원장은 기관 기록이라 남는다.
 */
export async function eraseAccount(user: CurrentUser) {
  const now = new Date();
  const files: string[] = [];
  let video: string | null = null;
  const inform: { orgId: string; link: string }[] = [];

  const profile = await db.candidateProfile.findUnique({
    where: { userId: user.id },
    include: {
      documents: { select: { file: true } },
      applications: { where: { status: { in: ACTIVE_APP } }, select: { orgId: true, submittedByAgencyId: true } },
      engagements: { where: { status: { in: ACTIVE_ENG } }, select: { agencyOrgId: true } },
    },
  });
  if (profile) {
    files.push(...profile.documents.map((d) => d.file));
    video = profile.videoFile;
    // 지원·상담 메시지가 함께 지워지므로 거기 붙은 파일도 지운다 (양쪽이 보낸 것 모두)
    const sent = await db.messageAttachment.findMany({ where: { file: { not: null }, message: { OR: [{ application: { candidateId: profile.id } }, { engagement: { candidateId: profile.id } }] } }, select: { file: true } });
    files.push(...sent.map((a) => a.file!));
    for (const a of profile.applications) {
      inform.push({ orgId: a.orgId, link: "/org/applications" });
      if (a.submittedByAgencyId) inform.push({ orgId: a.submittedByAgencyId, link: "/org/students" });
    }
    for (const e of profile.engagements) inform.push({ orgId: e.agencyOrgId, link: "/org/applications" });
    const labor = await db.consent.findMany({ where: { userId: user.id, kind: { startsWith: LABOR_PREFIX }, revokedAt: null }, select: { kind: true } });
    for (const c of labor) inform.push({ orgId: c.kind.slice(LABOR_PREFIX.length), link: "/org/workers" });
  }

  const org = user.role === "ORG_MEMBER" ? await getMyOrg(user.id) : null;
  const closesOrg = !!org && (await orgRole(user.id, org.id)) === "OWNER";
  if (org && closesOrg) files.push(...(await db.orgDocument.findMany({ where: { orgId: org.id }, select: { file: true } })).map((d) => d.file), ...(org.logoFile ? [org.logoFile] : []));

  await db.$transaction(async (tx) => {
    if (profile) {
      await tx.embedding.deleteMany({ where: { entityType: "CANDIDATE", entityId: profile.id } });
      await tx.candidateProfile.delete({ where: { id: profile.id } }); // 지원·상담·일정·메시지·후기·성적까지 함께 지워진다
    }
    if (org) {
      await tx.agencyEngagement.updateMany({ where: { counselorId: user.id }, data: { counselorId: null } });
      await tx.orgMember.deleteMany({ where: { userId: user.id } });
      if (closesOrg) {
        const open = { where: { orgId: org.id, status: { in: ["OPEN", "REVIEW", "DRAFT"] } }, data: { status: "CLOSED" } };
        await tx.jobPosting.updateMany(open);
        await tx.agencyService.updateMany(open);
        await tx.universityProgram.updateMany(open);
        await tx.pathway.updateMany(open);
        await tx.orgInvite.deleteMany({ where: { orgId: org.id } });
        await tx.orgDocument.deleteMany({ where: { orgId: org.id } });
        await tx.agencyPartnership.updateMany({ where: { OR: [{ agencyOrgId: org.id }, { universityOrgId: org.id }], status: { in: ["REQUESTED", "ACTIVE"] } }, data: { status: "ENDED" } });
        await tx.organization.update({ where: { id: org.id }, data: { verifyStatus: "SUSPENDED", suspendReason: "CLOSED_BY_OWNER", planUntil: now, logoFile: null, description: null, website: null, pendingNameVi: null, pendingNameEn: null, pendingNameAt: null } });
      }
    }
    const mine = { where: { userId: user.id } };
    await tx.session.deleteMany(mine);
    await tx.notification.deleteMany(mine);
    await tx.chatConversation.deleteMany(mine);
    await tx.pushSubscription.deleteMany(mine);
    await tx.savedSearch.deleteMany(mine);
    await tx.bookmark.deleteMany(mine);
    await tx.feedback.deleteMany(mine);
    await tx.passwordReset.deleteMany(mine);
    await tx.recoveryCode.deleteMany(mine);
    await tx.loginChallenge.deleteMany(mine);
    await tx.emailChange.deleteMany(mine);
    await tx.proxyRegistration.deleteMany(mine);
    await tx.orgInvite.deleteMany({ where: { email: user.email } });
    await tx.rateLimit.deleteMany({ where: { key: `login:u:${user.email}` } });
    await tx.consent.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
    await tx.user.update({ where: { id: user.id }, data: { email: deletedEmail(user.id), name: "—", passwordHash: "", totpSecret: null, totpEnabledAt: null, totpLastStep: null, status: "DELETED", deletedAt: now, emailNotify: false } });
    await tx.auditLog.create({ data: { actorId: user.id, action: "ACCOUNT_DELETED", target: `User:${user.id}`, meta: org && closesOrg ? { closedOrg: org.id } : undefined } });
  });

  // DB에서 지운 뒤 파일을 지운다 (실패해도 탈퇴는 끝난 상태)
  for (const f of files) await removeDocumentFile(f).catch((e) => console.error("[account] file", e));
  if (video) await removeVideoFile(video).catch((e) => console.error("[account] video", e));
  const seen = new Set<string>();
  for (const i of inform) {
    if (seen.has(i.orgId)) continue;
    seen.add(i.orgId);
    await notify(await orgMemberIds(i.orgId), "CANDIDATE_LEFT", {}, i.link);
  }
}
