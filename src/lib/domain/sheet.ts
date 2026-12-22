// 엑셀(xlsx)·CSV를 표로 읽기 — 순수 함수. 압축을 푸는 일은 lib/importFile.ts

/** 엑셀에서 저장한 CSV의 글자 방식을 알아낸다: UTF-8(BOM 유무), UTF-16, 한국어 엑셀의 CP949, 베트남어 CP1258 */
export function decodeCsv(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b).replace(/^\uFEFF/, "");
  } catch {
    const kr = new TextDecoder("euc-kr").decode(b);
    // 한글이 하나도 없거나 깨진 글자가 있으면 베트남어 엑셀로 본다
    return /[가-힣]/.test(kr) && !kr.includes("\uFFFD") ? kr : new TextDecoder("windows-1258").decode(b);
  }
}

export function parseCsv(text: string): string[][] {
  const first = text.slice(0, text.indexOf("\n") + 1 || undefined);
  const sep = ["\t", ";", ","].map((c) => ({ c, n: first.split(c).length })).sort((a, b) => b.n - a.n)[0].c;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) rows.push([...row, cell]);
  return rows;
}

const unxml = (s: string) =>
  s
    .replace(/_x000D_/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

const texts = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join("");
export const sharedStrings = (xml: string) => [...xml.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => texts(m[1] ?? ""));

const colOf = (ref: string) => [...ref.replace(/\d/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** 시트 XML → 표. 값은 화면에 보이는 모양이 아니라 저장된 값이다 (날짜는 일련번호) */
export function sheetRows(xml: string, shared: string[], maxRows = 1000): string[][] {
  const out: string[][] = [];
  for (const r of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    if (out.length >= maxRows) break;
    const row: string[] = [];
    for (const c of (r[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = colOf(c[1].match(/\br="([A-Z]+)\d+"/)?.[1] ?? "");
      const col = at >= 0 && at < 200 ? at : row.length;
      const type = c[1].match(/\bt="(\w+)"/)?.[1];
      const v = c[2]?.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "";
      while (row.length < col) row.push("");
      row[col] = type === "s" ? (shared[Number(v)] ?? "") : type === "inlineStr" ? texts(c[2] ?? "") : type === "b" ? (v === "1" ? "TRUE" : "FALSE") : unxml(v);
    }
    out.push(row);
  }
  return out;
}

/** 엑셀 날짜 일련번호(예: 46387) → YYYY-MM-DD. 이미 날짜 글이면 모양만 맞춘다 */
export function sheetDate(s: string): string {
  const v = s.trim();
  if (/^\d{5}(\.\d+)?$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 86400_000).toISOString().slice(0, 10);
  const ymd = v.match(/^(\d{4})[-./년]\s*(\d{1,2})[-./월]\s*(\d{1,2})일?\.?$/);
  if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
  const dmy = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  return dmy ? `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}` : v;
}
