// 기관 인증 서류 규칙 (CO-01, SA-01, LA-01, UN-01) — 순수 함수

export const ORG_DOC_KINDS = ["BIZ_REG", "LICENSE", "IEQAS", "OFFICE", "OTHER"] as const;
export type OrgDocKind = (typeof ORG_DOC_KINDS)[number];
export const ORG_DOC_MAX_COUNT = 20;

/** 유형별 필수 서류: 모두 사업자 등록, 유학원·송출기관은 인가증도 */
export function requiredOrgDocs(orgType: string): OrgDocKind[] {
  return orgType === "STUDY_AGENCY" || orgType === "LABOR_AGENT" ? ["BIZ_REG", "LICENSE"] : ["BIZ_REG"];
}

/** 아직 없는(반려된 것만 있는 경우 포함) 필수 서류 */
export function missingOrgDocs(orgType: string, docs: readonly { kind: string; status: string }[]): OrgDocKind[] {
  return requiredOrgDocs(orgType).filter((k) => !docs.some((d) => d.kind === k && d.status !== "REJECTED"));
}

/** 필수 서류 없이 승인하려면 확인 방법을 적어야 한다 */
export const approvalNeedsNote = (missing: readonly string[], note: string | null | undefined) => missing.length > 0 && !(note ?? "").trim();

/** 반려된 기관만, 필수 서류를 갖춘 뒤 다시 심사를 요청할 수 있다 */
export const canResubmit = (verifyStatus: string, missing: readonly string[]) => verifyStatus === "REJECTED" && missing.length === 0;
