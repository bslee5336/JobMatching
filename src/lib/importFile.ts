import "server-only";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { decodeCsv, parseCsv, sharedStrings, sheetRows } from "@/lib/domain/sheet";

const unzip = (file: string, entry: string) =>
  new Promise<string | null>((r) => execFile("unzip", ["-p", file, entry], { timeout: 10_000, maxBuffer: 12 * 1024 * 1024, killSignal: "SIGKILL", encoding: "utf8" }, (e, out) => r(e ? null : out)));

/** 올린 엑셀·CSV의 첫 시트를 표로 읽는다. 읽을 수 없으면 null */
export async function readTable(body: Buffer): Promise<string[][] | null> {
  let rows: string[][];
  if (body.readUInt32BE(0) === 0x504b0304) {
    const dir = await mkdtemp(path.join(tmpdir(), "kb-imp-"));
    try {
      const file = path.join(dir, "in.xlsx");
      await writeFile(file, body, { mode: 0o600 });
      const sheet = await unzip(file, "xl/worksheets/sheet1.xml");
      if (!sheet) return null;
      rows = sheetRows(sheet, sharedStrings((await unzip(file, "xl/sharedStrings.xml")) ?? ""));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  } else {
    if (body.includes(0) && !(body[0] === 0xff || body[0] === 0xfe)) return null;
    rows = parseCsv(decodeCsv(body));
  }
  return rows.filter((r) => r.some((c) => (c ?? "").trim() !== ""));
}
