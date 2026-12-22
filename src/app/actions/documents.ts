"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { currentCandidate } from "@/lib/auth/org";
import { reviewEffects } from "@/lib/domain/documents";
import { removeDocumentFile } from "@/lib/documents";
import { notify } from "@/lib/notify";

/** 후보자: 서류 삭제. 이미 반영된 검증(성적·학력)은 기록으로 남는다. */
export async function deleteDocument(formData: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  const doc = await db.candidateDocument.findFirst({ where: { id, candidateId: me.profile.id } });
  if (!doc) return;
  await db.candidateDocument.delete({ where: { id } });
  await removeDocumentFile(doc.file);
  // 이력서를 지우면 거기서 뽑은 글도 지운다
  if (doc.kind === "RESUME") await db.candidateProfile.update({ where: { id: me.profile.id }, data: { cvText: null, cvUploadedAt: null } });
  refresh();
}

/** 후보자: 지원한 기관에 공유할지 */
export async function setDocumentShare(formData: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const id = String(formData.get("id") ?? "");
  await db.candidateDocument.updateMany({ where: { id, candidateId: me.profile.id }, data: { shareWithOrgs: formData.get("share") === "1" } });
  refresh();
}

/** 운영자: 서류 검증·거절. 어학 성적표·졸업증명·경력증명이면 프로필에 검증 표시 */
export async function reviewDocument(formData: FormData) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return;
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (decision !== "VERIFIED" && decision !== "REJECTED") return;
  const note = String(formData.get("note") ?? "").trim().slice(0, 500) || null;
  if (decision === "REJECTED" && !note) return; // 거절에는 이유가 필요하다 (후보자가 다시 올릴 수 있게)
  const doc = await db.candidateDocument.findUnique({ where: { id }, include: { candidate: { select: { id: true, userId: true } } } });
  if (!doc || doc.status !== "PENDING") return;
  const fx = reviewEffects(doc.kind, decision, !!doc.languageScoreId);
  const now = new Date();
  await db.$transaction([
    db.candidateDocument.update({ where: { id }, data: { status: decision, reviewNote: note, reviewedById: user.id, reviewedAt: now } }),
    ...(fx.score && doc.languageScoreId ? [db.languageScore.update({ where: { id: doc.languageScoreId }, data: { verified: fx.score } })] : []),
    ...(fx.edu || fx.exp
      ? [db.candidateProfile.update({ where: { id: doc.candidateId }, data: { ...(fx.edu ? { eduVerifiedAt: now } : {}), ...(fx.exp ? { expVerifiedAt: now } : {}) } })]
      : []),
    db.auditLog.create({ data: { actorId: user.id, action: `DOCUMENT_${decision}`, target: `CandidateDocument:${id}`, meta: { kind: doc.kind } } }),
  ]);
  await notify([doc.candidate.userId], decision === "VERIFIED" ? "DOC_VERIFIED" : "DOC_REJECTED", { title: doc.title, note: note ?? "" }, "/profile#documents");
  refresh();
}
