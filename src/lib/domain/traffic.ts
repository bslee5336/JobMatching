// 방문 통계 분류 — 순수 함수. 개인을 구분하는 값(IP, 회원, 기기)은 다루지 않는다

/** 공개 화면만 센다. 로그인한 뒤의 화면은 null */
export function viewKey(path: string): string | null {
  const m = path.split(/[?#]/)[0].match(/^\/(?:ko|vi|en)(\/.*)?$/);
  if (!m) return null;
  const p = (m[1] ?? "").replace(/\/$/, "");
  const fixed: Record<string, string> = { "": "home", "/opportunities": "opportunities", "/news": "news", "/pathways": "pathways", "/signup": "signup", "/login": "login", "/for/company": "for-company", "/for/agency": "for-agency", "/for/university": "for-university" };
  if (fixed[p]) return `view:${fixed[p]}`;
  const opp = p.match(/^\/opportunities\/(jobs|agencies|programs)\/([a-z0-9-]{10,40})$/);
  if (opp) return `view:${{ jobs: "JOB", agencies: "AGENCY_SERVICE", programs: "UNIV_PROGRAM" }[opp[1]]}:${opp[2]}`;
  const org = p.match(/^\/orgs\/([a-z0-9-]{10,40})$/);
  return org ? `view:ORG:${org[1]}` : null;
}

/** 유입 경로: 광고·공유 링크의 utm_source가 있으면 그 값, 없으면 이전 사이트로 나눈다 */
export function sourceOf(utm: string, referrer: string, ownHost: string): string {
  const u = utm.toLowerCase().trim();
  if (/^[a-z0-9_-]{1,30}$/.test(u)) return u;
  let host = "";
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return "direct";
  }
  if (host === ownHost.replace(/:\d+$/, "")) return "direct";
  const known: [RegExp, string][] = [
    [/(^|\.)google\./, "google"], [/(^|\.)naver\.com$/, "naver"], [/(^|\.)(daum\.net|kakao\.com)$/, "kakao"], [/(^|\.)coccoc\.com$/, "coccoc"], [/(^|\.)bing\.com$/, "bing"],
    [/(^|\.)(facebook\.com|fb\.com|messenger\.com)$/, "facebook"], [/(^|\.)(zalo\.me|zaloapp\.com)$/, "zalo"], [/(^|\.)tiktok\.com$/, "tiktok"], [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"], [/(^|\.)instagram\.com$/, "instagram"], [/(^|\.)linkedin\.com$/, "linkedin"],
  ];
  return known.find(([re]) => re.test(host))?.[1] ?? "other-site";
}

/** 베트남 날짜 (YYYY-MM-DD) */
export const vnDay = (d = new Date()) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

/** 오늘까지 n일의 날짜들 (오래된 것부터) */
export const lastDays = (n: number, now = new Date()) => Array.from({ length: n }, (_, i) => vnDay(new Date(now.getTime() - (n - 1 - i) * 86400_000)));

/** 그 날짜가 든 주의 월요일 */
export function weekStart(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** 세로축 눈금: 0부터 보기 좋은 숫자로 (정수만) */
export function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 4, 5, 8, 10].map((m) => m * p).find((x) => x >= v && Number.isInteger(x / 4)) ?? Math.ceil(v / 4) * 4;
}
