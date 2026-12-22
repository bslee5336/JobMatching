import type { LeadData } from "@/lib/domain/leads";

/** 고용24 학력 표기 → EDU_LEVELS. 학력무관·모르는 값은 null */
export function eduOf(s: string | undefined): string | null {
  const v = s ?? "";
  if (v.includes("박사")) return "PHD";
  if (v.includes("석사")) return "MASTER";
  if (/4년/.test(v)) return "BACHELOR";
  if (/2~3년|전문대|초대졸/.test(v)) return "COLLEGE";
  if (v.includes("고졸")) return "HIGH_SCHOOL";
  if (v.includes("중졸")) return "MIDDLE_SCHOOL";
  return null;
}

/**
 * 공개 공고 → 기관 계정의 공고 초안. 원본에 없는 비자 종류는 비워 두므로 기관이 채우기 전에는 게시할 수 없다.
 */
export function draftFromLead(l: { title: string; region: string | null; url: string | null; closesAt: Date | null; data: unknown }, orgId: string, category: string) {
  const d = (l.data ?? {}) as LeadData;
  const lines = [
    l.title,
    d.industry && `업종: ${d.industry}`,
    d.salaryText && `임금: ${d.salaryText}`,
    d.career && `경력: ${d.career}`,
    d.minEdu && `학력: ${d.minEdu}`,
    l.closesAt && `접수 마감: ${new Date(l.closesAt.getTime() + 9 * 3600_000).toISOString().slice(0, 10)}`,
    `출처: 고용24${l.url ? ` ${l.url}` : ""}`,
  ];
  return {
    orgId,
    status: "DRAFT",
    workCountry: "KR",
    title: l.title.slice(0, 200),
    category,
    visaTypes: [],
    minEdu: eduOf(d.minEdu),
    salaryMin: d.salaryMin ?? 0,
    salaryMax: d.salaryMax ?? null,
    currency: "KRW",
    region: (l.region ?? "-").slice(0, 100),
    description: lines.filter(Boolean).join("\n"),
    descLang: "ko" as const,
  };
}
