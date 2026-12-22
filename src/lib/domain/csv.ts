/** 엑셀이 수식으로 실행하지 않도록 =, +, -, @ 등으로 시작하는 칸 앞에 작은따옴표를 붙인다 (숫자는 그대로) */
function cell(v: string | number | null | undefined) {
  let s = v == null ? "" : String(v);
  if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 엑셀에서 한글·베트남어가 깨지지 않게 BOM을 붙인다 */
export const toCsv = (rows: (string | number | null | undefined)[][]) => `\uFEFF${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
