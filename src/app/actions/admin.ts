"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { isLocale } from "@/lib/i18n/config";
import { notify, orgMemberIds } from "@/lib/notify";

export type ReviewState = { error?: "noteRequired" | "forbidden" | "invalid"; done?: boolean } | undefined;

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
    db.auditLog.create({
      data: { actorId: admin.id, action: `ORG_${decision}`, target: `Organization:${orgId}`, meta: note ? { note } : undefined },
    }),
  ]);

  await notify(await orgMemberIds(orgId), decision === "VERIFIED" ? "ORG_VERIFIED" : "ORG_REJECTED", {}, "/dashboard");
  revalidatePath(`/${lang}/admin/orgs`);
  return { done: true };
}
