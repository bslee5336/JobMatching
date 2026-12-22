import "server-only";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { docxText } from "@/lib/domain/cv";

// 이력서 파일 → 글. 믿을 수 없는 파일이라 앱 안에서 해석하지 않고, 시간·크기를 제한한 별도 프로그램으로 읽는다.
// 서버에 poppler-utils(pdftotext)와 unzip이 있어야 한다.

const LIMIT = { timeout: 15_000, maxBuffer: 6 * 1024 * 1024, killSignal: "SIGKILL" as const, env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8" } as unknown as NodeJS.ProcessEnv };

const run = (cmd: string, args: string[]) => new Promise<string | null>((resolve) => execFile(cmd, args, { ...LIMIT, encoding: "utf8" }, (err, out) => resolve(err ? null : out)));

/** 읽을 수 없으면 null, 글이 없는 파일(스캔본)이면 "" */
export async function cvToText(kind: "pdf" | "docx", body: Buffer): Promise<string | null> {
  const dir = await mkdtemp(path.join(tmpdir(), "kb-cv-"));
  try {
    const file = path.join(dir, `cv.${kind}`);
    await writeFile(file, body, { mode: 0o600 });
    if (kind === "pdf") return await run("pdftotext", ["-l", "10", "-enc", "UTF-8", "-nopgbrk", "-q", file, "-"]);
    const xml = await run("unzip", ["-p", file, "word/document.xml"]);
    return xml && xml.includes("<w:document") ? docxText(xml) : null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
