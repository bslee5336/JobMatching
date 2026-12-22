"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { currentCandidate } from "@/lib/auth/org";
import { notify, orgMemberIds } from "@/lib/notify";
import { canReview } from "@/lib/domain/trust";

/** SA-08 학생 후기: 상담이 끝난(COMPLETED) 본인 상담에만, 상담 1건에 1개 (다시 쓰면 고친다) */
export async function saveReview(fd: FormData) {
  const me = await currentCandidate();
  if (!me) return;
  const eng = await db.agencyEngagement.findFirst({ where: { id: String(fd.get("engagementId") ?? ""), candidateId: me.profile.id }, include: { service: { select: { title: true } } } });
  if (!eng || !canReview(eng.status)) return;
  const rating = Number(fd.get("rating"));
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return;
  const comment = String(fd.get("comment") ?? "").trim().slice(0, 1000) || null;
  const existing = await db.agencyReview.findUnique({ where: { engagementId: eng.id } });
  if (existing?.hidden) return; // 운영자가 가린 후기는 고칠 수 없다
  await db.agencyReview.upsert({
    where: { engagementId: eng.id },
    create: { engagementId: eng.id, agencyOrgId: eng.agencyOrgId, candidateId: me.profile.id, rating, comment },
    update: { rating, comment },
  });
  if (!existing) await notify(await orgMemberIds(eng.agencyOrgId), "REVIEW_NEW", { title: eng.service.title, n: rating }, `/opportunities/agencies/${eng.serviceId}`);
  refresh();
}
