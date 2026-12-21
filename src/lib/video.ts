import "server-only";
import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/auth/session";
import { getMyOrg } from "@/lib/auth/org";
import { LABOR_PREFIX } from "@/lib/labor";
import { dataDir } from "@/lib/storage";

// 영상 자기소개 (CA-06): 서버 로컬 디스크(DATA_DIR/videos)에 저장하고 앱이 권한을 확인한 뒤 내보낸다.
// 앞단 nginx의 업로드 크기 제한(10MB)에 걸리지 않도록 브라우저가 4MB 조각으로 나눠 올린다.

export const VIDEO_MAX_BYTES = 60 * 1024 * 1024;
export const VIDEO_CHUNK_BYTES = 4 * 1024 * 1024;
export const VIDEO_MAX_SECONDS = 150;

export const videoDir = () => path.join(dataDir(), "videos");
const tmpDir = () => path.join(videoDir(), "tmp");

/** 파일 이름은 우리가 만든 것만 쓴다 (경로 조작 방지) */
const SAFE = /^[a-z0-9]+-[a-f0-9]{16}\.(mp4|webm|mov)$/;
export const videoPath = (file: string) => (SAFE.test(file) ? path.join(videoDir(), file) : null);

/** 앞부분 바이트로 형식 확인: MP4/MOV(ftyp), WebM(EBML) */
export function sniffVideo(head: Buffer): { ext: "mp4" | "webm" | "mov"; mime: string } | null {
  if (head.length >= 12 && head.subarray(4, 8).toString("latin1") === "ftyp") {
    const brand = head.subarray(8, 12).toString("latin1");
    return brand === "qt  " ? { ext: "mov", mime: "video/quicktime" } : { ext: "mp4", mime: "video/mp4" };
  }
  if (head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return { ext: "webm", mime: "video/webm" };
  return null;
}

const uploadIdOk = (id: string) => /^[a-zA-Z0-9_-]{8,64}$/.test(id);
const partPath = (candidateId: string, uploadId: string) => path.join(tmpDir(), `${candidateId}-${uploadId}.part`);

export type ChunkResult = { ok: true; done: boolean; size: number } | { ok: false; error: string; status: number };

/**
 * 조각 하나를 이어 붙인다. offset은 지금까지 받은 크기와 같아야 한다 (순서대로, 중복 없이).
 * 마지막 조각(offset + 길이 = total)이면 형식을 확인하고 프로필에 연결한 뒤 이전 영상을 지운다.
 */
export async function appendChunk(candidateId: string, uploadId: string, offset: number, total: number, body: Buffer): Promise<ChunkResult> {
  if (!uploadIdOk(uploadId)) return { ok: false, error: "invalid", status: 400 };
  if (!Number.isInteger(total) || total <= 0 || total > VIDEO_MAX_BYTES) return { ok: false, error: "tooLarge", status: 413 };
  if (!Number.isInteger(offset) || offset < 0 || body.length === 0 || body.length > VIDEO_CHUNK_BYTES || offset + body.length > total) return { ok: false, error: "invalid", status: 400 };

  await mkdir(tmpDir(), { recursive: true });
  const part = partPath(candidateId, uploadId);
  const current = await stat(part).then((s) => s.size).catch(() => 0);
  if (offset !== current) return { ok: false, error: "offset", status: 409 };
  if (offset === 0) {
    const kind = sniffVideo(body.subarray(0, 16));
    if (!kind) return { ok: false, error: "format", status: 415 };
    // 같은 사람이 중간에 그만둔 이전 업로드 조각은 지운다
    for (const f of await readdir(tmpDir())) if (f.startsWith(`${candidateId}-`) && f !== path.basename(part)) await rm(path.join(tmpDir(), f), { force: true });
  }
  const fh = await open(part, "a");
  try {
    await fh.write(body);
  } finally {
    await fh.close();
  }
  const size = offset + body.length;
  if (size < total) return { ok: true, done: false, size };

  // 마지막 조각: 확정
  const head = Buffer.alloc(16);
  const rh = await open(part, "r");
  try {
    await rh.read(head, 0, 16, 0);
  } finally {
    await rh.close();
  }
  const kind = sniffVideo(head);
  if (!kind) {
    await rm(part, { force: true });
    return { ok: false, error: "format", status: 415 };
  }
  const rand = randomBytes(8).toString("hex");
  const file = `${candidateId.toLowerCase().replace(/[^a-z0-9]/g, "")}-${rand}.${kind.ext}`;
  await rename(part, path.join(videoDir(), file));
  const prev = await db.candidateProfile.findUnique({ where: { id: candidateId }, select: { videoFile: true } });
  await db.candidateProfile.update({ where: { id: candidateId }, data: { videoFile: file, videoMime: kind.mime, videoSize: size, videoUploadedAt: new Date() } });
  // 자막 작업 예약 (scripts/transcribe.ts가 처리). 새 영상이면 이전 자막은 버린다
  const job = { videoFile: file, status: "PENDING", lang: null, segments: [], translations: {}, summary: {}, error: null, attempts: 0 };
  await db.videoTranscript.upsert({ where: { candidateId }, create: { candidateId, ...job }, update: job });
  if (prev?.videoFile && prev.videoFile !== file) await removeVideoFile(prev.videoFile);
  return { ok: true, done: true, size };
}

export async function removeVideoFile(file: string) {
  const p = videoPath(file);
  if (p) await rm(p, { force: true });
}

/**
 * 영상을 볼 수 있는 사람: 본인, 운영자, 후보자가 정보 공유에 동의(SHARE_WITH_ORG)하고 지원·상담 중인 기관,
 * 송출을 위임받은 송출기관.
 */
/**
 * 후보자 자료(영상·서류)를 볼 수 있는 관계.
 * OWNER 본인, ADMIN 운영자, LABOR 위임받은 송출기관, ORG 공유 동의 + 지원(학생 확인 후)이나 상담이 있는 기관.
 */
export type CandidateAccess = "OWNER" | "ADMIN" | "LABOR" | "ORG";
export async function candidateAccess(user: CurrentUser, candidate: { id: string; userId: string }): Promise<CandidateAccess | null> {
  if (user.id === candidate.userId) return "OWNER";
  if (user.role === "ADMIN") return "ADMIN";
  if (user.role !== "ORG_MEMBER") return null;
  const org = await getMyOrg(user.id);
  if (!org) return null;
  const consent = await db.consent.findFirst({
    where: { userId: candidate.userId, revokedAt: null, kind: { in: [`SHARE_WITH_ORG:${org.id}`, `${LABOR_PREFIX}${org.id}`] } },
    select: { kind: true },
    orderBy: { kind: "asc" }, // LABOR_DELEGATION 이 SHARE_WITH_ORG 보다 먼저
  });
  if (!consent) return null;
  if (consent.kind.startsWith(LABOR_PREFIX)) return "LABOR";
  const [app, eng] = await Promise.all([
    db.application.findFirst({ where: { candidateId: candidate.id, orgId: org.id, status: { not: "PENDING_STUDENT" } }, select: { id: true } }),
    db.agencyEngagement.findFirst({ where: { candidateId: candidate.id, agencyOrgId: org.id }, select: { id: true } }),
  ]);
  return app || eng ? "ORG" : null;
}

export async function canViewVideo(user: CurrentUser, candidate: { id: string; userId: string }) {
  return (await candidateAccess(user, candidate)) !== null;
}

/** Range 요청을 지원하는 파일 응답 (영상 탐색용) */
export async function videoResponse(file: string, mime: string, range: string | null) {
  const p = videoPath(file);
  if (!p) return new Response(null, { status: 404 });
  const size = await stat(p).then((s) => s.size).catch(() => -1);
  if (size < 0) return new Response(null, { status: 404 });
  const headers: Record<string, string> = { "Content-Type": mime, "Accept-Ranges": "bytes", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const m = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    let end = m[1] && m[2] ? Number(m[2]) : size - 1;
    end = Math.min(end, size - 1);
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    start = Math.max(0, start);
    const stream = Readable.toWeb(createReadStream(p, { start, end })) as ReadableStream;
    return new Response(stream, { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
  }
  const stream = Readable.toWeb(createReadStream(p)) as ReadableStream;
  return new Response(stream, { status: 200, headers: { ...headers, "Content-Length": String(size) } });
}
