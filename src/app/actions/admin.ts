"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { isLocale } from "@/lib/i18n/config";
import { notify, orgMemberIds } from "@/lib/notify";
import { seenNames } from "@/lib/domain/orgProfile";
import { approvalNeedsNote, missingOrgDocs } from "@/lib/domain/orgDocs";

export type ReviewState = { error?: "noteRequired" | "docsMissing" | "changed" | "forbidden" | "invalid"; done?: boolean } | undefined;

const schema = z.object({
  orgId: z.string().min(1),
  decision: z.enum(["VERIFIED", "REJECTED"]),
  note: z.string().trim().max(500).optional(),
  lang: z.string(),
});

export async function reviewOrganization(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  // 액션은 스스로 권한을 다시 확인한다 (클라이언트를 신뢰하지 않음)
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN") return { error: "forbidden" };

  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success || !isLocale(parsed.data.lang)) return { error: "invalid" };
  const { orgId, decision, note, lang } = parsed.data;
  if (decision === "REJECTED" && !note) return { error: "noteRequired" };
  const org = await db.organization.findUnique({ where: { id: orgId }, select: { type: true, verifyStatus: true, nameVi: true, nameEn: true, documents: { select: { kind: true, status: true } } } });
  // 심사 대기 중인 기관만 처리한다 (정지·탈퇴한 기관을 오래된 화면에서 되살리지 않게)
  if (!org || org.verifyStatus !== "PENDING") return { error: "invalid" };
  // 심사 화면을 연 뒤 기관이 이름을 바꿨으면 새 이름을 보고 다시 결정하게 한다
  if (decision === "VERIFIED" && formData.get("seen") !== seenNames(org)) return { error: "changed" };
  // 필수 서류 없이 승인하려면 어떻게 확인했는지 적는다 (감사 기록에 남음)
  const missing = missingOrgDocs(org.type, org.documents);
  if (decision === "VERIFIED" && approvalNeedsNote(missing, note)) return { error: "docsMissing" };

  await db.$transaction([
    db.organization.update({
      where: { id: orgId },
      data: {
        verifyStatus: decision,
        reviewNote: decision === "REJECTED" ? note : null,
        reviewedAt: new Date(),
        reviewedById: admin.id,
      },
    }),
    // 승인하면 확인한 서류도 함께 검증 처리한다
    ...(decision === "VERIFIED"
      ? [db.orgDocument.updateMany({ where: { orgId, status: "PENDING" }, data: { status: "VERIFIED", reviewedById: admin.id, reviewedAt: new Date() } })]
      : []),
    db.auditLog.create({
      data: { actorId: admin.id, action: `ORG_${decision}`, target: `Organization:${orgId}`, meta: { ...(note ? { note } : {}), ...(missing.length ? { missingDocs: missing } : {}) } },
    }),
  ]);

  await notify(await orgMemberIds(orgId), decision === "VERIFIED" ? "ORG_VERIFIED" : "ORG_REJECTED", {}, "/dashboard");
  revalidatePath(`/${lang}/admin/orgs`);
  return { done: true };
}
