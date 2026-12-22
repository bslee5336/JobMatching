import "server-only";
import { db } from "@/lib/db";
import { agencyRecord, maskName, ratingSummary } from "@/lib/domain/trust";

/** SA-08 유학원 검증 실적: 플랫폼에 기록된 상담·대행 지원 결과와 학생 후기 */
export async function agencyTrust(agencyOrgId: string) {
  const [engs, apps, reviews] = await Promise.all([
    db.agencyEngagement.findMany({ where: { agencyOrgId }, select: { status: true } }),
    db.application.findMany({ where: { submittedByAgencyId: agencyOrgId, studentConfirmedAt: { not: null } }, select: { status: true } }),
    db.agencyReview.findMany({ where: { agencyOrgId, hidden: false }, orderBy: { createdAt: "desc" }, include: { candidate: { select: { user: { select: { name: true } } } } } }),
  ]);
  return {
    record: agencyRecord(
      engs.map((e) => e.status),
      apps.map((a) => a.status),
    ),
    rating: ratingSummary(reviews.map((r) => r.rating)),
    recent: reviews.slice(0, 5).map((r) => ({ id: r.id, rating: r.rating, comment: r.comment, createdAt: r.createdAt, author: maskName(r.candidate.user.name) })),
  };
}
