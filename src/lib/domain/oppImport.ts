// 공고 일괄 등록: 표의 한 줄 → 등록 폼과 같은 입력 — 순수 함수
import { AGENCY_SCOPES, CONSULT_LANGS, COUNTRIES, CURRENCIES, EDU_LEVELS, JOB_CATEGORIES, KR_VISA_TYPES, STUDY_LEVELS, normalizeVisa, type OppTypeCode } from "@/lib/domain/catalog";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { sheetDate } from "@/lib/domain/sheet";

export const IMPORT_MAX_ROWS = 100;
type Col = { key: string; must?: boolean; type?: "enum" | "list" | "bool" | "int" | "num" | "date" | "month" | "csv"; values?: readonly string[] };

const lang: Col = { key: "descLang", must: true, type: "enum", values: CONSULT_LANGS };
export const COLUMNS: Record<OppTypeCode, Col[]> = {
  JOB: [
    { key: "title", must: true }, { key: "category", must: true, type: "enum", values: JOB_CATEGORIES }, { key: "workCountry", must: true, type: "enum", values: COUNTRIES }, { key: "region", must: true },
    { key: "visaTypes", type: "list", values: KR_VISA_TYPES }, { key: "minEdu", type: "enum", values: EDU_LEVELS }, { key: "minExperienceMonths", type: "int" }, { key: "minTopik", type: "int" },
    { key: "salaryMin", must: true, type: "int" }, { key: "salaryMax", type: "int" }, { key: "currency", must: true, type: "enum", values: CURRENCIES }, { key: "housing", type: "bool" },
    { key: "closesAt", type: "date" }, { key: "headcount", type: "int" }, { key: "description", must: true }, lang,
  ],
  UNIV_PROGRAM: [
    { key: "title", must: true }, { key: "level", must: true, type: "enum", values: STUDY_LEVELS }, { key: "major" }, { key: "intake", must: true, type: "month" }, { key: "durationWeeks", type: "int" },
    { key: "minEdu", type: "enum", values: EDU_LEVELS }, { key: "minTopik", type: "int" }, { key: "minIelts", type: "num" }, { key: "minGpa", type: "num" }, { key: "tuitionKrwPerSem", must: true, type: "int" },
    { key: "dormKrwPerSem", type: "int" }, { key: "minFundsUsd", type: "int" }, { key: "acceptsAgencyApplications", type: "bool" }, { key: "closesAt", type: "date" }, { key: "headcount", type: "int" }, { key: "description" }, lang,
  ],
  AGENCY_SERVICE: [
    { key: "title", must: true }, { key: "levels", must: true, type: "list", values: STUDY_LEVELS }, { key: "scope", type: "list", values: AGENCY_SCOPES }, { key: "feeAmount", must: true, type: "int" },
    { key: "feeCurrency", must: true, type: "enum", values: CURRENCIES }, { key: "consultLangs", must: true, type: "list", values: CONSULT_LANGS }, { key: "branches", type: "csv" }, { key: "online", type: "bool" }, { key: "description", must: true }, lang,
  ],
};

/** 화면에 보이는 칸 이름 */
export function columnLabel(key: string, d: Dictionary) {
  if (key === "closesAt" || key === "headcount") return d.deadline[key];
  return (d.orgOpp.fields as Record<string, string>)[key] ?? key;
}

const ENUM_OF: Record<string, (d: Dictionary) => Record<string, string>> = {
  category: (d) => d.enums.jobCategory, minEdu: (d) => d.enums.edu, level: (d) => d.enums.studyLevel, levels: (d) => d.enums.studyLevel, scope: (d) => d.enums.agencyScope,
  workCountry: (d) => d.countries, consultLangs: (d) => d.enums.locale, descLang: (d) => d.enums.locale,
};
export const valueLabel = (key: string, code: string, d: Dictionary) => ENUM_OF[key]?.(d)[code] ?? code;

const norm = (s: string) => s.normalize("NFC").toLowerCase().replace(/[\s*()（）·,./_-]/g, "");
// "X"는 한국에서는 아니요, 베트남에서는 표시(예)라서 어느 쪽으로도 읽지 않는다
const YES = new Set(["y", "yes", "o", "true", "1", "예", "네", "있음", "제공", "가능", "허용", "có", "co", "✓", "v"].map(norm));

/** 첫 줄에서 칸을 찾는다. 이름은 코드나 세 언어 어느 것이든 된다 */
export function mapHeader(kind: OppTypeCode, header: string[], dicts: Dictionary[]) {
  const cols = COLUMNS[kind];
  const at = new Map<string, number>();
  header.forEach((h, i) => {
    const n = norm(h);
    const c = n && cols.find((x) => !at.has(x.key) && (norm(x.key) === n || dicts.some((d) => norm(columnLabel(x.key, d)) === n)));
    if (c) at.set(c.key, i);
  });
  return { at, missing: cols.filter((c) => c.must && !at.has(c.key)).map((c) => c.key) };
}

/** 한 줄 → 폼 입력. 알아볼 수 없는 선택 값은 그대로 넘겨 뒤의 검사에서 걸리게 한다 */
export function rowToForm(kind: OppTypeCode, row: string[], at: Map<string, number>, dicts: Dictionary[]) {
  const fd = new FormData();
  const unknown: string[] = [];
  const code = (c: Col, raw: string) => {
    if (c.key === "visaTypes") return normalizeVisa(raw);
    const n = norm(raw);
    return c.values!.find((v) => norm(v) === n || dicts.some((d) => norm(valueLabel(c.key, v, d)) === n)) ?? raw;
  };
  for (const c of COLUMNS[kind]) {
    const raw = (row[at.get(c.key) ?? -1] ?? "").trim();
    if (c.type === "bool") {
      if (YES.has(norm(raw))) fd.set(c.key, "on");
    } else if (c.type === "enum") {
      const v = raw ? code(c, raw) : "";
      if (v && !c.values!.includes(v)) unknown.push(c.key);
      fd.set(c.key, v);
    } else if (c.type === "list") {
      for (const part of raw.split(/[,;|\n·]+/).map((x) => x.trim()).filter(Boolean)) {
        const v = code(c, part);
        if (!c.values!.includes(v)) unknown.push(c.key);
        fd.append(c.key, v);
      }
    } else if (c.type === "int" || c.type === "num") fd.set(c.key, raw.replace(/[,\s₩₫$]|원|đ|VND|KRW|USD/gi, ""));
    else if (c.type === "date") fd.set(c.key, sheetDate(raw));
    else if (c.type === "month") fd.set(c.key, sheetDate(raw).slice(0, 7));
    else fd.set(c.key, raw);
  }
  return { fd, unknown: [...new Set(unknown)] };
}
