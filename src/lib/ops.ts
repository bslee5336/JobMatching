import "server-only";
import { createHash } from "node:crypto";
import { readFile, statfs, access } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { dataDir } from "@/lib/storage";
import { notify } from "@/lib/notify";
import { adminIds } from "@/lib/billing";

// 운영 상태: 오류 기록(같은 오류는 묶음), 상태 점검(DB·디스크·백업·작업 대기열)

/** 숫자·id·따옴표 안 값을 지워 같은 종류의 오류를 하나로 묶는다 */
export function errorFingerprint(kind: string, message: string, route?: string) {
  const norm = message
    .replace(/c[a-z0-9]{24}/g, "<id>")
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "<uuid>")
    .replace(/\d+/g, "<n>")
    .replace(/"[^"]*"|'[^']*'/g, "<s>")
    .slice(0, 300);
  return createHash("sha1").update(`${kind}|${route ?? ""}|${norm}`).digest("hex");
}

const NOTIFY_EVERY_MS = 24 * 3600_000;

/** 오류 기록. 처음 보거나 하루 넘게 알리지 않은 오류면 운영자에게 알린다. 기록 실패는 삼킨다. */
export async function recordError(kind: "REQUEST" | "JOB" | "HEALTH", message: string, opts: { path?: string; route?: string; digest?: string } = {}) {
  try {
    const fingerprint = errorFingerprint(kind, message, opts.route ?? opts.path);
    const now = new Date();
    const row = await db.errorLog.upsert({
      where: { fingerprint },
      create: { fingerprint, kind, message: message.slice(0, 2000), path: opts.path?.slice(0, 300), digest: opts.digest },
      update: { count: { increment: 1 }, lastAt: now, message: message.slice(0, 2000), path: opts.path?.slice(0, 300), digest: opts.digest },
    });
    if (!row.notifiedAt || now.getTime() - row.notifiedAt.getTime() > NOTIFY_EVERY_MS) {
      await db.errorLog.update({ where: { id: row.id }, data: { notifiedAt: now } });
      await notify(await adminIds(), "SYSTEM_ALERT", { title: `${kind}: ${message.slice(0, 120)}` }, "/admin/system");
    }
  } catch (e) {
    console.error("[ops] recordError failed", e instanceof Error ? e.message : e);
  }
}

export const backupDir = () => path.resolve(/*turbopackIgnore: true*/ process.env.BACKUP_DIR || path.join(dataDir(), "..", "backups"));

export type Health = {
  ok: boolean;
  db: { ok: boolean; ms: number };
  disk: { freeGb: number; ok: boolean } | null;
  dataWritable: boolean;
  backup: { ok: boolean; at: string | null; ageHours: number | null; message?: string };
  queues: { transcriptPending: number; transcriptFailed: number; embeddingsMissing: number };
  errors24h: number;
};

/** 상태 점검. ok는 서비스가 요청을 처리할 수 있는지(DB·디스크) — 백업 지연은 경고로만 본다 */
export async function healthReport(): Promise<Health> {
  const t0 = Date.now();
  const dbOk = await db.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
  const ms = Date.now() - t0;
  const dir = dataDir();
  const disk = await statfs(dir)
    .then((s) => {
      const freeGb = Math.round(((s.bavail * s.bsize) / 1024 ** 3) * 10) / 10;
      return { freeGb, ok: freeGb >= 2 };
    })
    .catch(() => null);
  const dataWritable = await access(dir, constants.W_OK).then(() => true).catch(() => false);
  const backup = await readFile(path.join(backupDir(), "last.json"), "utf8")
    .then((s) => JSON.parse(s) as { ok: boolean; at: string; message?: string })
    .then((b) => {
      const ageHours = Math.round(((Date.now() - new Date(b.at).getTime()) / 3600_000) * 10) / 10;
      return { ok: b.ok && ageHours < 36, at: b.at, ageHours, message: b.message };
    })
    .catch(() => ({ ok: false, at: null, ageHours: null }));
  const [transcriptPending, transcriptFailed, errors24h, embeddingsMissing] = dbOk
    ? await Promise.all([
        db.videoTranscript.count({ where: { status: { in: ["PENDING", "RUNNING"] } } }),
        db.videoTranscript.count({ where: { status: "FAILED" } }),
        recentErrorCount(),
        missingEmbeddings(),
      ])
    : [0, 0, 0, 0];
  return {
    ok: dbOk && (disk?.ok ?? true) && dataWritable,
    db: { ok: dbOk, ms },
    disk,
    dataWritable,
    backup,
    queues: { transcriptPending, transcriptFailed, embeddingsMissing },
    errors24h,
  };
}

async function missingEmbeddings() {
  const rows = await db.$queryRaw<{ n: bigint }[]>`
    SELECT (SELECT count(*) FROM "CandidateProfile" c WHERE NOT EXISTS (SELECT 1 FROM "Embedding" e WHERE e."entityType" = 'CANDIDATE' AND e."entityId" = c.id))
         + (SELECT count(*) FROM "JobPosting" j WHERE j.status = 'OPEN' AND NOT EXISTS (SELECT 1 FROM "Embedding" e WHERE e."entityType" = 'JOB' AND e."entityId" = j.id))
         + (SELECT count(*) FROM "UniversityProgram" p WHERE p.status = 'OPEN' AND NOT EXISTS (SELECT 1 FROM "Embedding" e WHERE e."entityType" = 'UNIV_PROGRAM' AND e."entityId" = p.id))
         + (SELECT count(*) FROM "AgencyService" s WHERE s.status = 'OPEN' AND NOT EXISTS (SELECT 1 FROM "Embedding" e WHERE e."entityType" = 'AGENCY_SERVICE' AND e."entityId" = s.id)) AS n`;
  return Number(rows[0]?.n ?? 0);
}

/** 최근 24시간에 생긴(또는 다시 생긴) 오류 종류 수 */
export function recentErrorCount() {
  return db.errorLog.count({ where: { lastAt: { gt: new Date(Date.now() - 86400_000) } } });
}

/** n일 전 시각 (서버 컴포넌트에서 Date.now를 직접 쓰지 않도록) */
export function daysAgo(n: number) {
  return new Date(Date.now() - n * 86400_000);
}
