// 증빙 서류 (Phase 5) — 순수 규칙. 저장·권한은 src/lib/documents.ts

export const DOC_KINDS = ["LANG_CERT", "DIPLOMA", "TRANSCRIPT", "CAREER_CERT", "PASSPORT", "BANK_STATEMENT", "HEALTH_CHECK", "OTHER"] as const;
export type DocKind = (typeof DOC_KINDS)[number];

/** 기본적으로 기관에 보이지 않는 서류 (본인이 켜야 공유) */
export const PRIVATE_DOC_KINDS: readonly DocKind[] = ["PASSPORT", "BANK_STATEMENT"];

/** nginx 업로드 제한(10MB) 안쪽 */
export const DOC_MAX_BYTES = 8 * 1024 * 1024;
export const DOC_MAX_COUNT = 30;
/** 이력서는 /api/cv로만 올린다. 검증 대상이 아니라 보관만 하므로 상태는 FILED */
export const RESUME_KIND = "RESUME";
export const DOC_STATUSES = ["PENDING", "VERIFIED", "REJECTED"] as const;

export type DocFormat = { ext: "pdf" | "png" | "jpg"; mime: string };

/** 앞부분 바이트로 형식 확인 — PDF·PNG·JPEG만 받는다 (확장자·브라우저가 보낸 형식은 믿지 않음) */
export function sniffDocument(head: Uint8Array): DocFormat | null {
  const b = (i: number) => head[i];
  if (head.length >= 5 && String.fromCharCode(b(0), b(1), b(2), b(3), b(4)) === "%PDF-") return { ext: "pdf", mime: "application/pdf" };
  if (head.length >= 8 && b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47 && b(4) === 0x0d && b(5) === 0x0a && b(6) === 0x1a && b(7) === 0x0a)
    return { ext: "png", mime: "image/png" };
  if (head.length >= 3 && b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  return null;
}

/** 표시용 파일 이름: 경로·제어 문자를 빼고 120자로 자른다 */
export function safeTitle(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "";
  const clean = base.replace(/[\u0000-\u001f\u007f<>"]/g, "").trim();
  return (clean || "document").slice(0, 120);
}

export type ReviewEffect = { score?: "VERIFIED" | "REJECTED"; edu?: boolean; exp?: boolean };

/**
 * 운영자 검토 결과가 프로필에 주는 효과.
 * 어학 성적표 → 연결된 성적의 검증 상태, 졸업증명·성적증명 → 학력 검증, 경력증명 → 경력 검증.
 * 거절은 성적을 '거절'로만 바꾸고 학력·경력 검증은 건드리지 않는다(다른 서류로 이미 검증됐을 수 있음).
 */
export function reviewEffects(kind: string, decision: "VERIFIED" | "REJECTED", hasScore: boolean): ReviewEffect {
  if (kind === "LANG_CERT") return hasScore ? { score: decision } : {};
  if (decision !== "VERIFIED") return {};
  if (kind === "DIPLOMA" || kind === "TRANSCRIPT") return { edu: true };
  if (kind === "CAREER_CERT") return { exp: true };
  return {};
}

/** 기관 화면에 보여 줄 서류인가: 위임받은 송출기관·운영자·본인은 전부, 일반 기관은 공유 켠 것만 */
export function visibleTo(access: "OWNER" | "ADMIN" | "LABOR" | "ORG", doc: { shareWithOrgs: boolean }) {
  return access !== "ORG" || doc.shareWithOrgs;
}
