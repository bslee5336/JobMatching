// 이력서 처리 규칙 (Phase 11) — 순수 함수. 파일에서 글을 뽑는 일은 lib/cv.ts
import { EDU_LEVELS, eduRank, type EduLevel, type JobCategory } from "@/lib/domain/catalog";
import type { Extraction } from "@/lib/matching/extract";

export const CV_MAX_BYTES = 8 * 1024 * 1024;
export const CV_TEXT_MAX = 8000;
/** 이보다 짧으면 스캔한 그림이거나 빈 파일로 본다 */
export const CV_TEXT_MIN = 80;

/** 앞부분 바이트로 형식 확인. DOCX는 ZIP이라 안의 document.xml까지 읽어 봐야 확정된다 */
export type CvKind = "pdf" | "docx" | "png" | "jpg";
export function sniffCv(head: Uint8Array): CvKind | null {
  if (head.length >= 5 && String.fromCharCode(...head.subarray(0, 5)) === "%PDF-") return "pdf";
  if (head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 3 && head[3] === 4) return "docx";
  if (head.length >= 4 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return "png";
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpg";
  return null;
}

/** PNG·JPEG 머리글에서 가로·세로를 읽는다 (압축을 풀기 전에 지나치게 큰 그림을 거르려고) */
export function imageSize(b: Buffer): { w: number; h: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) {
      i++;
      continue;
    }
    // SOF0~SOF15 (DHT·JPG·DAC 제외)
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/** word/document.xml → 글 (문단마다 줄바꿈) */
export function docxText(xml: string) {
  return xml
    .replace(/<w:tab\b[^>]*>/g, "\t")
    .replace(/<\/w:p>|<w:br\b[^>]*>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

const PERSONAL_LABEL =
  /^\s*[-•*·]?\s*(họ\s*(và|&)?\s*tên|tên|ngày\s*(tháng\s*năm\s*)?sinh|năm\s*sinh|giới\s*tính|địa\s*chỉ|nơi\s*ở|quê\s*quán|hộ\s*khẩu|cmnd|cccd|số\s*(cmnd|cccd|hộ\s*chiếu)|hôn\s*nhân|tình\s*trạng\s*hôn\s*nhân|tôn\s*giáo|dân\s*tộc|điện\s*thoại|sđt|số\s*điện\s*thoại|email|e-mail|facebook|zalo|skype|linkedin|성명|이름|성별|생년월일|나이|주소|거주지|연락처|전화(번호)?|휴대폰|이메일|여권(번호)?|주민(등록)?번호|혼인|결혼|종교|국적|(full\s*)?name|date\s*of\s*birth|dob|birth\s*date|age|gender|sex|address|phone|mobile|tel|nationality|religion|marital\s*status|passport(\s*no\.?)?|id\s*(card|number))\s*(\(.*?\))?\s*[:：|\t]/i;

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

/** 글자 인식에서 성조가 빠지거나 틀린 이름표도 잡도록, 성조를 없앤 글로도 본다 */
const LOOSE_LABEL =
  /^[^a-z0-9]*(ho\s*(va|&)?\s*ten|ngay\s*(thang\s*nam\s*)?sinh|nam\s*sinh|sinh\s*ngay|gioi\s*tinh|dia\s*chi|noi\s*o|que\s*quan|ho\s*khau|cmnd|cccd|so\s*(cmnd|cccd|ho\s*chieu|dien\s*thoai)|(tinh\s*trang\s*)?hon\s*nhan|ton\s*giao|dan\s*toc|dien\s*thoai|sdt|e-?mail|facebook|zalo|date\s*of\s*birth)\b/;

/** 두 글의 편집 거리 (한도를 넘으면 한도+1) */
function distance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}

/**
 * AI로 보내거나 저장하기 전에 개인 식별 정보를 지운다: 이름표가 붙은 줄, 본인 이름, 이메일·전화·링크·긴 번호, 생년월일.
 * 자동으로 지우는 것이라 완벽하지 않다 — 방침에도 그렇게 적는다.
 */
export function scrubCv(text: string, name: string, fromOcr = false) {
  const own = fold(name).split(/\s+/).filter(Boolean).join(" ");
  const lines = text
    .normalize("NFC")
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => !PERSONAL_LABEL.test(l) && !(fromOcr && LOOSE_LABEL.test(fold(l))))
    // 글자 인식이 이름을 한두 글자 틀리게 읽은 줄
    .filter((l) => !(fromOcr && own.length >= 5 && distance(fold(l).replace(/[^\p{L} ]/gu, "").replace(/\s+/g, " ").trim(), own, 2) <= 2))
    // 이름만 적힌 줄(이력서 맨 위)과 이름이 들어간 부분
    .filter((l) => !own || fold(l).replace(/\s+/g, " ").trim() !== own)
    .map((l) => (own && fold(l).replace(/\s+/g, " ").includes(own) ? l.replace(new RegExp(name.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "gi"), "[…]") : l));
  return lines
    .join("\n")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[…]")
    .replace(/\b(?:https?:\/\/|www\.)\S+|\b(?:facebook|fb|zalo|linkedin|m)\.(?:com|me)\/\S*/gi, "[…]")
    .replace(/(?<![\d.])(?:\+?\d{1,3}[-. ]?)?\(?0?\d{2,4}\)?[-. ]?\d{3,4}[-. ]?\d{3,4}(?![\d])/g, (m) => (m.replace(/\D/g, "").length >= 9 ? "[…]" : m))
    .replace(/(?<!\d)(?:0?[1-9]|[12]\d|3[01])[/.-](?:0?[1-9]|1[0-2])[/.-](?:19[5-9]\d|200\d|201[0-5])(?!\d)/g, "[…]")
    .replace(/(?<!\d)(?:19[5-9]\d|200\d)[/.-](?:0?[1-9]|1[0-2])[/.-](?:0?[1-9]|[12]\d|3[01])(?!\d)/g, "[…]")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, CV_TEXT_MAX);
}

// ───────── AI를 쓸 수 없을 때: 낱말로 찾기 ─────────

const CATEGORY_WORDS: Record<JobCategory, RegExp> = {
  MANUFACTURING: /cnc|máy\s*tiện|máy\s*phay|gia\s*công|sản\s*xuất|lắp\s*ráp|vận\s*hành\s*máy|생산|제조|가공|조립|manufactur|machin(ist|ing)|assembly/i,
  WELDING: /thợ\s*hàn|hàn\s*(tig|mig|mag|co2|que|điện)|용접|weld/i,
  CONSTRUCTION: /xây\s*dựng|công\s*trình|건설|건축|construction|civil\s*engineer/i,
  ENGINEERING: /kỹ\s*sư|thiết\s*kế\s*cơ\s*khí|엔지니어|설계|(mechanical|electrical|design)\s*engineer/i,
  IT: /lập\s*trình|phần\s*mềm|developer|software|java\b|javascript|python|react|개발자|프로그래머|소프트웨어/i,
  OFFICE_ADMIN: /hành\s*chính|văn\s*phòng|kế\s*toán|nhân\s*sự|사무|회계|총무|인사\s*(담당|팀)|office\s*(admin|assistant)|accountant|human\s*resources/i,
  INTERPRETER: /phiên\s*dịch|biên\s*dịch|통역|번역|interpret|translat(or|ion)/i,
  SALES: /bán\s*hàng|kinh\s*doanh|sales|marketing|영업|판매|마케팅/i,
  HOSPITALITY: /nhà\s*hàng|khách\s*sạn|đầu\s*bếp|phục\s*vụ|호텔|식당|요리|조리|서빙|restaurant|hotel|barista|chef/i,
  CAREGIVING: /điều\s*dưỡng|hộ\s*lý|chăm\s*sóc\s*(người|bệnh)|요양|간호|간병|nurs(e|ing)|caregiv/i,
  LOGISTICS: /kho\s*(vận|hàng)|logistics|giao\s*nhận|xuất\s*nhập\s*khẩu|물류|창고|warehouse|forwarding/i,
  AGRICULTURE: /nông\s*nghiệp|trồng\s*trọt|chăn\s*nuôi|thủy\s*sản|농업|농장|축산|수산|agricultur|farm/i,
};

const SKILL_WORDS = [
  "CNC", "AutoCAD", "SolidWorks", "Excel", "PowerPoint", "Photoshop", "Java", "JavaScript", "TypeScript", "Python", "React", "Node.js", "PHP", "SQL", "C#", "C++", "SAP", "PLC", "TIG", "MIG", "MAG", "Figma",
] as const;

const EDU_WORDS: [EduLevel, RegExp][] = [
  ["PHD", /tiến\s*sĩ|박사|\bph\.?\s?d\b|doctorate/i],
  ["MASTER", /thạc\s*sĩ|석사|master('s|\s+of|\s+degree)/i],
  ["BACHELOR", /tốt\s*nghiệp\s*(trường\s*)?đại\s*học|cử\s*nhân|kỹ\s*sư\s*(ngành|chuyên)|bằng\s*đại\s*học|대학교\s*졸업|학사|bachelor/i],
  ["COLLEGE", /cao\s*đẳng|전문대|전문학사|(junior|community|vocational)\s*college|associate\s*degree/i],
  ["HIGH_SCHOOL", /trung\s*học\s*phổ\s*thông|\bthpt\b|고등학교\s*졸업|고졸|high\s*school/i],
];

/** "3 năm kinh nghiệm", "경력 3년", "3 years of experience"처럼 분명히 적힌 경력만 읽는다 */
function experienceMonths(t: string): number | null {
  const m =
    t.match(/(\d{1,2})\s*năm\s*(?:làm\s*việc|kinh\s*nghiệm)/i) ?? t.match(/kinh\s*nghiệm\s*[:：]?\s*(\d{1,2})\s*năm/i) ?? t.match(/경력\s*[:：]?\s*(?:총\s*)?(\d{1,2})\s*년/) ?? t.match(/(\d{1,2})\s*년\s*(?:이상\s*)?(?:의\s*)?경력/) ?? t.match(/(\d{1,2})\+?\s*years?\s*(?:of\s*)?(?:\w+\s*){0,2}experience/i);
  const y = m ? Number(m[1]) : 0;
  return y > 0 && y <= 50 ? y * 12 : null;
}

export function ruleExtract(text: string): Extraction {
  const t = text.normalize("NFC");
  const jobCategories = (Object.keys(CATEGORY_WORDS) as JobCategory[])
    .map((c) => ({ c, n: (t.match(new RegExp(CATEGORY_WORDS[c].source, "gi")) ?? []).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
    .map((x) => x.c);
  const skills = SKILL_WORDS.filter((s) => new RegExp(`(?<![\\p{L}\\p{N}])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}+#])`, "iu").test(t));
  const wantsStudy = /du\s*học|유학|study\s*(abroad|in\s*korea)/i.test(t);
  return {
    jobCategories,
    skills: [...skills].slice(0, 10),
    experienceMonths: experienceMonths(t),
    highestEdu: EDU_WORDS.find(([, re]) => re.test(t))?.[0] ?? null,
    // 이력서에 '유학'이라고 적혀 있을 때만 유학 목표로 본다. 취업 목표는 사용자가 고른다
    goals: wantsStudy ? ["STUDY_DEGREE"] : [],
    studyLevels: [],
    majors: [],
    evidence: [],
  };
}

// ───────── 프로필에 채우기 ─────────

export type FillField = "jobCategories" | "skills" | "experienceMonths" | "highestEdu" | "goals" | "studyLevels" | "majors";
export type ProfileNow = { skills: string[]; experienceMonths: number | null; highestEdu: string | null; goals: string[]; jobCategories: string[]; studyLevels: string[]; majors: string[] };

/**
 * 이력서 값으로 프로필을 채운다. 비어 있는 칸만 채우고, 기술은 없는 것만 더한다.
 * 이미 적은 값은 바꾸지 않고, 다르면 conflicts로 돌려줘 사용자가 고르게 한다.
 */
export function planFill(now: ProfileNow, e: Extraction) {
  const patch: Partial<ProfileNow> = {};
  const conflicts: FillField[] = [];
  const have = new Set(now.skills.map(fold));
  const more = e.skills.filter((s) => !have.has(fold(s)));
  if (more.length && now.skills.length < 20) patch.skills = [...now.skills, ...more].slice(0, 20);
  for (const k of ["jobCategories", "goals", "studyLevels", "majors"] as const) {
    if (e[k].length === 0) continue;
    if (now[k].length === 0) patch[k] = [...e[k]];
    else if (e[k].some((v) => !(now[k] as string[]).includes(v))) conflicts.push(k);
  }
  if (e.experienceMonths != null) {
    if (now.experienceMonths == null) patch.experienceMonths = e.experienceMonths;
    else if (now.experienceMonths !== e.experienceMonths) conflicts.push("experienceMonths");
  }
  if (e.highestEdu && (EDU_LEVELS as readonly string[]).includes(e.highestEdu)) {
    if (!now.highestEdu) patch.highestEdu = e.highestEdu;
    else if (eduRank(now.highestEdu) !== eduRank(e.highestEdu)) conflicts.push("highestEdu");
  }
  // 취업 목표가 하나도 없고 직무·경력이 보이면 한국 취업으로 시작한다 (화면에서 바꿀 수 있다)
  if (now.goals.length === 0 && !patch.goals && (e.jobCategories.length > 0 || e.experienceMonths != null)) patch.goals = ["JOB_KR"];
  return { patch, filled: Object.keys(patch) as FillField[], conflicts };
}
