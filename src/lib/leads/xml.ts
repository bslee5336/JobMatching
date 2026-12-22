// 공공 API·RSS의 단순한 XML(목록 안의 항목, 항목 안의 값)만 읽는 작은 파서. 외부 엔터티·DTD는 처리하지 않는다.

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
    const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** <tag>…</tag> 안의 원본 문자열들 */
export function blocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<${esc(tag)}(?:\\s[^>]*)?(?<!/)>([\\s\\S]*?)</${esc(tag)}>`, "g");
  return [...xml.matchAll(re)].map((m) => m[1]);
}

/** 첫 번째 <tag> 값 (CDATA·엔터티 해석, 앞뒤 공백 제거). 없으면 "" */
export function value(xml: string, tag: string): string {
  const raw = blocks(xml, tag)[0];
  if (raw === undefined) return "";
  const parts = raw.split(/<!\[CDATA\[([\s\S]*?)\]\]>/);
  return parts.map((p, i) => (i % 2 ? p : decodeEntities(p))).join("").trim();
}

/** HTML 조각 → 글자만 */
export function plain(html: string) {
  return decodeEntities(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}
