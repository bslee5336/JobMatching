// 도메인 코드 목록. 화면 라벨은 사전(enums.*)에서 같은 코드로 번역한다.

export const JOB_CATEGORIES = [
  "MANUFACTURING",
  "WELDING",
  "CONSTRUCTION",
  "ENGINEERING",
  "IT",
  "OFFICE_ADMIN",
  "INTERPRETER",
  "SALES",
  "HOSPITALITY",
  "CAREGIVING",
  "LOGISTICS",
  "AGRICULTURE",
] as const;
export type JobCategory = (typeof JOB_CATEGORIES)[number];

/**
 * 한국 근무 공고에 선택 가능한 비자.
 * E-9(고용허가제)는 정부 간(EPS) 경로로만 알선 가능하므로 목록에 없고, 서버에서도 거부한다.
 */
export const KR_VISA_TYPES = ["E-7-1", "E-7-2", "E-7-3", "E-7-4", "D-10", "F-2", "F-4", "F-5", "F-6", "H-2"] as const;
export type KrVisaType = (typeof KR_VISA_TYPES)[number];
export const FORBIDDEN_VISA_TYPES = ["E-9"] as const;

/**
 * 이미 해당 체류 자격이 있어야 받을 수 있는 비자 → 인정되는 현재 자격.
 * F-2·F-4·F-5·F-6·H-2·D-10은 본인 자격으로 취업하는 경우이고,
 * E-7-4(숙련기능인력)는 주로 한국에서 E-9·E-10·H-2로 일하던 사람이 전환한다.
 * 공고의 비자가 모두 이 목록이면 베트남에서 새로 지원할 수 있는 경로가 없다.
 */
export const STATUS_ONLY_VISAS: Record<string, readonly string[]> = {
  "F-2": ["F-2"],
  "F-4": ["F-4"],
  "F-5": ["F-5"],
  "F-6": ["F-6"],
  "H-2": ["H-2"],
  // 국내 대학 졸업(예정) 유학생(D-2)은 졸업 후 D-10(구직)으로 바꿀 수 있다
  "D-10": ["D-10", "D-2"],
  "E-7-4": ["E-7-4", "E-9", "E-10", "H-2"],
};
/** 사용자가 입력한 비자 표기 정규화: "f4", "F 4", "F-4" → "F-4" */
export function normalizeVisa(v: string | null | undefined) {
  const s = (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = s.match(/^([A-Z])(\d+)$/);
  if (!m) return s;
  // E74 → E-7-4, E10 → E-10, D10 → D-10, F4 → F-4
  if (m[1] === "E" && m[2].length === 2 && m[2][0] === "7") return `E-7-${m[2][1]}`;
  return `${m[1]}-${m[2]}`;
}

/** E-7 계열은 학력·경력 요건이 엄격하다 (MIN_EDU를 HARD로 판정) */
export const isE7 = (visa: string) => visa.startsWith("E-7");

export const EDU_LEVELS = ["MIDDLE_SCHOOL", "HIGH_SCHOOL", "COLLEGE", "BACHELOR", "MASTER", "PHD"] as const;
export type EduLevel = (typeof EDU_LEVELS)[number];
export const eduRank = (e: string | null | undefined) => (e ? EDU_LEVELS.indexOf(e as EduLevel) : -1);

export const STUDY_LEVELS = ["LANG", "BACHELOR", "MASTER", "PHD"] as const;
/** 한국 대학 졸업 학위 (전문학사 이상) */
export const KR_GRAD_LEVELS = ["COLLEGE", "BACHELOR", "MASTER", "PHD"] as const;
/** 졸업생 취업 연결 필터: D-10(구직)과 E-7 전문·준전문 */
export const GRAD_VISAS = ["D-10", "E-7-1", "E-7-2", "E-7-3"] as const;
export type StudyLevel = (typeof STUDY_LEVELS)[number];

/** 대학 과정별 최소 학력 기본값 (프로그램에 minEdu가 없을 때) */
export const DEFAULT_MIN_EDU: Record<StudyLevel, EduLevel> = {
  LANG: "HIGH_SCHOOL",
  BACHELOR: "HIGH_SCHOOL",
  MASTER: "BACHELOR",
  PHD: "MASTER",
};

export const AGENCY_SCOPES = ["CONSULT", "APPLY_PROXY", "TRANSLATION", "VISA", "DORM", "PICKUP"] as const;
export type AgencyScope = (typeof AGENCY_SCOPES)[number];

export const GOALS = ["JOB_KR", "JOB_VN", "STUDY_LANG", "STUDY_DEGREE"] as const;
export type Goal = (typeof GOALS)[number];

export const LANGUAGE_TESTS = ["TOPIK_I", "TOPIK_II", "IELTS", "TOEFL"] as const;
export type LanguageTest = (typeof LANGUAGE_TESTS)[number];

export const CURRENCIES = ["KRW", "VND", "USD"] as const;
export const COUNTRIES = ["KR", "VN"] as const;
export const CONSULT_LANGS = ["vi", "ko", "en"] as const;

export const OPP_TYPES = ["JOB", "AGENCY_SERVICE", "UNIV_PROGRAM"] as const;
export type OppTypeCode = (typeof OPP_TYPES)[number];

/** URL 경로용 짧은 이름 */
export const OPP_SLUG: Record<OppTypeCode, string> = { JOB: "jobs", AGENCY_SERVICE: "agencies", UNIV_PROGRAM: "programs" };
export const SLUG_OPP: Record<string, OppTypeCode> = { jobs: "JOB", agencies: "AGENCY_SERVICE", programs: "UNIV_PROGRAM" };

/** 기관 유형 → 등록하는 기회 유형 */
export const ORG_OPP_TYPE = { COMPANY: "JOB", STUDY_AGENCY: "AGENCY_SERVICE", UNIVERSITY: "UNIV_PROGRAM" } as const;

export function isOneOf<T extends string>(list: readonly T[], v: unknown): v is T {
  return typeof v === "string" && (list as readonly string[]).includes(v);
}
