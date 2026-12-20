// 제휴 유학원 성과 지표 (UN-04) — 순수 함수

export type PartnerMetrics = { submitted: number; offered: number; admitted: number; completed: number; visaDenied: number; withdrawn: number; admitRate: number | null };

const ADMITTED = ["ACCEPTED", "VISA_PROCESSING", "COMPLETED"];

/** 대행 지원 목록으로 지표를 계산한다. 학생 확인 전(PENDING_STUDENT)은 제외. */
export function partnerMetrics(apps: { status: string; hadOffer?: boolean }[]): PartnerMetrics {
  const list = apps.filter((a) => a.status !== "PENDING_STUDENT");
  const count = (pred: (a: (typeof list)[number]) => boolean) => list.filter(pred).length;
  const admitted = count((a) => ADMITTED.includes(a.status));
  const decided = count((a) => ADMITTED.includes(a.status) || a.status === "REJECTED" || a.status === "VISA_DENIED");
  return {
    submitted: list.length,
    offered: count((a) => a.status === "OFFERED" || !!a.hadOffer || ADMITTED.includes(a.status)),
    admitted,
    completed: count((a) => a.status === "COMPLETED"),
    visaDenied: count((a) => a.status === "VISA_DENIED"),
    withdrawn: count((a) => a.status === "WITHDRAWN"),
    admitRate: decided ? Math.round((admitted / decided) * 100) : null,
  };
}
