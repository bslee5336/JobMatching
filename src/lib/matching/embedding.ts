// 로컬 다국어 임베딩 (Phase 5) — 순수 함수. 계산은 scripts/embed.ts(백그라운드), 사용은 engine.ts
// 모델: multilingual-e5-small (한·베·영 공통 384차원). e5는 대칭 비교에 "query: " 접두어를 권한다.
import { createHash } from "node:crypto";

export const EMBED_MODEL = "Xenova/multilingual-e5-small";
export const EMBED_DIM = 384;
/** 계산 방식(라이브러리 주버전·양자화)이 바뀌면 올린다 → 해시가 달라져 전부 다시 계산 (섞이지 않게) */
export const EMBED_PIPELINE = "tfjs4-q8-mean";
export const EMBED_ENTITY = ["CANDIDATE", "JOB", "UNIV_PROGRAM", "AGENCY_SERVICE"] as const;
export type EmbedEntity = (typeof EMBED_ENTITY)[number];

const clip = (s: string | null | undefined, n: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const join = (parts: (string | number | null | undefined | false)[]) => parts.filter((p): p is string => typeof p === "string" && p.length > 0).join(". ");

/** 후보자 임베딩 입력: 이름·연락처·생년월일 같은 개인 식별 정보는 넣지 않는다 */
export function candidateEmbedText(p: {
  summary: string | null;
  cvText?: string | null;
  skills: string[];
  goals: string[];
  highestEdu: string | null;
  experienceMonths: number | null;
  jobPreference?: { jobCategories: string[]; workCountries: string[] } | null;
  studyPreference?: { levels: string[]; majors: string[] } | null;
}) {
  return (
    "query: " +
    join([
      p.goals.length && `goals ${p.goals.join(" ")}`,
      p.jobPreference?.jobCategories.length && `jobs ${p.jobPreference.jobCategories.join(" ")}`,
      p.jobPreference?.workCountries.length && `work in ${p.jobPreference.workCountries.join(" ")}`,
      p.studyPreference?.levels.length && `study ${p.studyPreference.levels.join(" ")}`,
      p.studyPreference?.majors.length && `majors ${p.studyPreference.majors.join(", ")}`,
      p.skills.length && `skills ${p.skills.join(", ")}`,
      p.highestEdu && `education ${p.highestEdu}`,
      p.experienceMonths != null && `experience ${p.experienceMonths} months`,
      clip(p.summary, 1000),
      clip(p.cvText, 1500),
    ])
  );
}

export function jobEmbedText(j: { title: string; category: string; workCountry: string; visaTypes: string[]; region: string; description: string }) {
  return "query: " + join([j.title, `job ${j.category}`, `work in ${j.workCountry} ${j.region}`, j.visaTypes.length && `visa ${j.visaTypes.join(" ")}`, clip(j.description, 1500)]);
}

export function programEmbedText(p: { title: string; level: string; major: string | null; description: string }) {
  return "query: " + join([p.title, `study ${p.level}`, p.major && `major ${p.major}`, clip(p.description, 1500)]);
}

export function serviceEmbedText(s: { title: string; levels: string[]; description: string }) {
  return "query: " + join([s.title, `study consulting ${s.levels.join(" ")}`, clip(s.description, 1500)]);
}

export const textHash = (text: string) => createHash("sha1").update(`${EMBED_MODEL}|${EMBED_PIPELINE}|${text}`).digest("hex");

/** Float32 little-endian 바이트 ↔ 벡터 */
export function toBytes(v: ArrayLike<number>): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(v.length * 4);
  const view = new DataView(buf);
  for (let i = 0; i < v.length; i++) view.setFloat32(i * 4, v[i], true);
  return new Uint8Array(buf);
}

export function fromBytes(b: Uint8Array): Float32Array {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out = new Float32Array(Math.floor(b.byteLength / 4));
  for (let i = 0; i < out.length; i++) out[i] = view.getFloat32(i * 4, true);
  return out;
}

export function cosine(a: Float32Array, b: Float32Array) {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * 의미 유사도 가점 (0~8점, fit 항목에 더한다).
 * e5 유사도는 0.85~0.93에 몰려 있어(샘플 데이터 측정) 0.85 이하는 0, 0.93 이상은 만점으로 펴서 쓴다.
 * 규칙 판정·다른 항목보다 작게 두어, 비슷한 글이라는 이유만으로 순위가 뒤집히지 않게 한다.
 */
export function semanticBonus(similarity: number | null | undefined) {
  if (similarity == null || !Number.isFinite(similarity)) return 0;
  const t = (similarity - 0.85) / 0.08;
  return Math.round(Math.max(0, Math.min(1, t)) * 8);
}
