import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataDir } from "@/lib/storage";

// 증빙 서류 파일 (DATA_DIR/documents). 파일 이름은 서버가 만든 것만 쓴다.

export const docDir = () => path.join(dataDir(), "documents");
const SAFE = /^[a-z0-9]+-[a-f0-9]{16}\.(pdf|png|jpg|docx)$/;
export const docPath = (file: string) => (SAFE.test(file) ? path.join(docDir(), file) : null);

export async function writeDocumentFile(candidateId: string, fmt: { ext: "pdf" | "png" | "jpg" | "docx" }, body: Buffer) {
  await mkdir(docDir(), { recursive: true, mode: 0o700 });
  const file = `${candidateId}-${randomBytes(8).toString("hex")}.${fmt.ext}`;
  await writeFile(path.join(docDir(), file), body, { mode: 0o600, flag: "wx" });
  return file;
}

export async function removeDocumentFile(file: string) {
  const p = docPath(file);
  if (p) await rm(p, { force: true });
}

/**
 * 서류 응답. 형식은 업로드 때 바이트로 확인한 것만 쓰고, 브라우저가 다른 형식으로 해석하지 못하게 막는다.
 * download=true면 내려받기, 아니면 새 탭에서 보기.
 */
export async function documentResponse(doc: { file: string; mime: string; title: string }, download: boolean) {
  const p = docPath(doc.file);
  if (!p) return new Response(null, { status: 404 });
  const body = await readFile(p).catch(() => null);
  if (!body) return new Response(null, { status: 404 });
  const name = encodeURIComponent(doc.title).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": doc.mime,
      "Content-Length": String(body.length),
      "Content-Disposition": `${download || doc.file.endsWith(".docx") ? "attachment" : "inline"}; filename*=UTF-8''${name}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'self'",
      "Referrer-Policy": "no-referrer",
    },
  });
}
