"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentOrgMember, orgRole } from "@/lib/auth/org";
import { getCurrentUser } from "@/lib/auth/session";
import { adminIds } from "@/lib/billing";
import { removeDocumentFile } from "@/lib/documents";
import { notify, orgMemberIds } from "@/lib/notify";
import { canResubmit, missingOrgDocs } from "@/lib/domain/orgDocs";

export type OrgDocState = { error?: "forbidden" | "invalid" | "missing"; ok?: boolean } | undefined;

async function owner() {
  const me = await currentOrgMember();
  return me && (await orgRole(me.user.id, me.org.id)) === "OWNER" ? me : null;
}

/** 대표: 서류 삭제. 검증된 서류는 인증 근거이므로 지울 수 없다 */
export async function deleteOrgDocument(fd: FormData) {
  const me = await owner();
  if (!me) return;
  const doc = await db.orgDocument.findFirst({ where: { id: String(fd.get("id") ?? ""), orgId: me.org.id } });
  if (!doc) return;
  const r = await db.orgDocument.deleteMany({ where: { id: doc.id, status: { not: "VERIFIED" } } });
  if (r.count > 0) await removeDocumentFile(doc.file);
  refresh();
}

const Resubmit = z.object({ bizRegNo: z.string().trim().min(3).max(50), agencyLicenseNo: z.string().trim().max(50).optional() });

/** 대표: 반려된 기관이 번호를 고치고 서류를 갖춰 다시 심사를 요청 */
export async function resubmitOrg(_prev: OrgDocState, fd: FormData): Promise<OrgDocState> {
  const me = await owner();
  if (!me) return { error: "forbidden" };
  const p = Resubmit.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "invalid" };
  const needsLicense = me.org.type === "STUDY_AGENCY" || me.org.type === "LABOR_AGENT";
  if (needsLicense && !p.data.agencyLicenseNo) return { error: "invalid" };
  const docs = await db.orgDocument.findMany({ where: { orgId: me.org.id }, select: { kind: true, status: true } });
  const missing = missingOrgDocs(me.org.type, docs);
  if (me.org.verifyStatus !== "REJECTED") return { error: "forbidden" };
  if (!canResubmit(me.org.verifyStatus, missing)) return { error: "missing" };
  const r = await db.organization.updateMany({
    where: { id: me.org.id, verifyStatus: "REJECTED" },
    data: { verifyStatus: "PENDING", bizRegNo: p.data.bizRegNo, ...(needsLicense ? { agencyLicenseNo: p.data.agencyLicenseNo } : {}) },
  });
  if (r.count === 0) return { error: "forbidden" };
  await db.auditLog.create({ data: { actorId: me.user.id, action: "ORG_RESUBMITTED", target: `Organization:${me.org.id}`, meta: { from: { bizRegNo: me.org.bizRegNo, agencyLicenseNo: me.org.agencyLicenseNo } } } });
  await notify(await adminIds(), "ORG_RESUBMITTED", { title: me.org.nameKo }, "/admin/orgs");
  refresh();
  return { ok: true };
}

/** 운영자: 서류 한 장 검증·반려 (반려는 사유 필수) */
export async function reviewOrgDocument(fd: FormData) {
  const admin = await getCurrentUser();
  if (admin?.role !== "ADMIN") return;
  const decision = String(fd.get("decision") ?? "");
  const note = String(fd.get("note") ?? "").trim().slice(0, 500) || null;
  if (decision !== "VERIFIED" && decision !== "REJECTED") return;
  if (decision === "REJECTED" && !note) return;
  const doc = await db.orgDocument.findUnique({ where: { id: String(fd.get("id") ?? "") } });
  if (!doc) return;
  const r = await db.orgDocument.updateMany({ where: { id: doc.id, status: "PENDING" }, data: { status: decision, reviewNote: note, reviewedById: admin.id, reviewedAt: new Date() } });
  if (r.count === 0) return;
  await db.auditLog.create({ data: { actorId: admin.id, action: `ORG_DOCUMENT_${decision}`, target: `OrgDocument:${doc.id}`, meta: { kind: doc.kind, orgId: doc.orgId } } });
  if (decision === "REJECTED") await notify(await orgMemberIds(doc.orgId), "ORG_DOC_REJECTED", { title: doc.title, note: note ?? "" }, "/org/verify");
  refresh();
}
