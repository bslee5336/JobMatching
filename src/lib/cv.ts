import "server-only";
import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { CV_TEXT_MIN, docxText, imageSize, type CvKind } from "@/lib/domain/cv";

// 이력서 파일 → 글. 믿을 수 없는 파일이라 앱 안에서 해석하지 않고, 시간·메모리·크기를 제한한 별도 프로그램으로 읽는다.
// 서버에 poppler-utils(pdftotext·pdftoppm), unzip, tesseract-ocr(kor·vie·eng), util-linux(prlimit)가 있어야 한다.

const BASE = { maxBuffer: 6 * 1024 * 1024, killSignal: "SIGKILL" as const, encoding: "utf8" as const, env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8", OMP_THREAD_LIMIT: "2" } as unknown as NodeJS.ProcessEnv };

const run = (cmd: string, args: string[], timeout = 15_000) =>
  new Promise<string | null>((resolve) => execFile("prlimit", ["--as=2147483648", "--", cmd, ...args], { ...BASE, timeout }, (err, out) => resolve(err ? null : out)));

const OCR_PAGES = 3;
const OCR_TOTAL_MS = 45_000;
const MAX_PIXELS = 50_000_000;

// 글자 인식은 CPU를 많이 쓰므로 한 번에 하나만 돌리고, 줄이 길면 받지 않는다
let queue: Promise<unknown> = Promise.resolve();
let waiting = 0;
async function oneAtATime<T>(fn: () => Promise<T>): Promise<T | null> {
  if (waiting >= 4) return null;
  waiting++;
  const mine = queue.then(fn, fn);
  queue = mine.catch(() => undefined);
  try {
    return await mine;
  } finally {
    waiting--;
  }
}

async function ocr(files: string[]) {
  const until = Date.now() + OCR_TOTAL_MS;
  let text = "";
  for (const f of files) {
    const left = until - Date.now();
    if (left < 2_000) break;
    text += `${(await run("tesseract", [f, "stdout", "-l", "vie+kor+eng", "--psm", "3"], left)) ?? ""}\n`;
  }
  return text;
}

export type CvText = { text: string; ocr: boolean };

/** 읽을 수 없는 파일이면 null, 글자를 찾지 못하면 빈 글, 글자 인식 줄이 길면 "busy" */
export async function cvToText(kind: CvKind, body: Buffer): Promise<CvText | "busy" | null> {
  const dir = await mkdtemp(path.join(tmpdir(), "kb-cv-"));
  try {
    const file = path.join(dir, `cv.${kind}`);
    await writeFile(file, body, { mode: 0o600 });
    if (kind === "docx") {
      const xml = await run("unzip", ["-p", file, "word/document.xml"]);
      return xml && xml.includes("<w:document") ? { text: docxText(xml), ocr: false } : null;
    }
    if (kind === "pdf") {
      const text = await run("pdftotext", ["-l", "10", "-enc", "UTF-8", "-nopgbrk", "-q", file, "-"]);
      if (text === null) return null;
      if (text.replace(/\s/g, "").length >= CV_TEXT_MIN) return { text, ocr: false };
      // 글이 없는 PDF는 스캔본으로 보고 그림으로 바꿔 읽는다 (긴 변 2600px로 고정 — 큰 용지로 메모리를 쓰지 못하게)
      const out = await oneAtATime(async () => {
        if ((await run("pdftoppm", ["-l", String(OCR_PAGES), "-gray", "-scale-to", "2600", "-png", file, path.join(dir, "page")], 20_000)) === null) return "";
        const pages = (await readdir(dir)).filter((f) => f.startsWith("page") && f.endsWith(".png")).sort();
        return ocr(pages.map((p) => path.join(dir, p)));
      });
      return out === null ? "busy" : { text: out, ocr: true };
    }
    const size = imageSize(body);
    if (!size || size.w * size.h > MAX_PIXELS || size.w < 200 || size.h < 200) return null;
    const out = await oneAtATime(() => ocr([file]));
    return out === null ? "busy" : { text: out, ocr: true };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
