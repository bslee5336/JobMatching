// 영상 자기소개 자막 작업 (chaohan-ai.timer가 10분마다 실행, 개발: npx tsx scripts/transcribe.ts)
// 1) ffmpeg로 소리만 뽑아 16kHz WAV  2) 로컬 whisper.cpp로 자막(언어 자동 감지)
// 3) AI 처리에 동의한 후보자만 Claude로 한·베·영 번역·요약 (글자만 보냄, 영상·소리는 서버 밖으로 나가지 않음)
// 필요: .env의 WHISPER_BIN, WHISPER_MODEL (deploy/devsrv2/install-whisper.sh), ffmpeg
import "dotenv/config";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { parseWhisperJson } from "../src/lib/domain/transcript";
import { summarizeTranscript } from "../src/lib/ai/videoSummary";
import { aiConfigured } from "../src/lib/ai/claude";

const run = promisify(execFile);
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
const MAX_ATTEMPTS = 3;
const STALE_MS = 30 * 60_000;
const dataDir = () => path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data"));
const SAFE = /^[a-z0-9]+-[a-f0-9]{16}\.(mp4|webm|mov)$/;

async function ready() {
  const bin = process.env.WHISPER_BIN;
  const model = process.env.WHISPER_MODEL;
  if (!bin || !model) return null;
  try {
    await access(bin);
    await access(model);
    await run(process.env.FFMPEG_BIN || "ffmpeg", ["-version"], { timeout: 10_000 });
    return { bin, model, ffmpeg: process.env.FFMPEG_BIN || "ffmpeg" };
  } catch {
    return null;
  }
}

async function transcribe(tool: NonNullable<Awaited<ReturnType<typeof ready>>>, videoFile: string) {
  if (!SAFE.test(videoFile)) throw new Error("bad video file name");
  const dir = await mkdtemp(path.join(tmpdir(), "kb-asr-"));
  try {
    const wav = path.join(dir, "a.wav");
    await run(tool.ffmpeg, ["-nostdin", "-loglevel", "error", "-i", path.join(dataDir(), "videos", videoFile), "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-t", "180", wav], { timeout: 120_000 });
    const base = path.join(dir, "out");
    await run(tool.bin, ["-m", tool.model, "-f", wav, "-l", "auto", "-t", String(Number(process.env.WHISPER_THREADS) || 4), "-oj", "-of", base, "-np", "-ml", "80", "-sow"], { timeout: 900_000, maxBuffer: 16 * 1024 * 1024 });
    return parseWhisperJson(JSON.parse(await readFile(`${base}.json`, "utf8")));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function main() {
  // 오래 RUNNING인 것(작업 중 중단)은 다시 시도
  await db.videoTranscript.updateMany({ where: { status: "RUNNING", updatedAt: { lt: new Date(Date.now() - STALE_MS) } }, data: { status: "PENDING" } });
  const jobs = await db.videoTranscript.findMany({ where: { status: "PENDING", attempts: { lt: MAX_ATTEMPTS } }, orderBy: { createdAt: "asc" }, take: 5 });
  if (jobs.length === 0) return console.log(JSON.stringify({ ok: true, done: 0 }));
  const tool = await ready();
  if (!tool) return console.log(JSON.stringify({ ok: false, pending: jobs.length, reason: "whisper or ffmpeg not installed" }));

  let done = 0;
  for (const job of jobs) {
    // 작업 중에 영상이 바뀌었으면 건너뛴다 (업로드 때 새 작업으로 바뀜)
    const claimed = await db.videoTranscript.updateMany({ where: { candidateId: job.candidateId, status: "PENDING", videoFile: job.videoFile }, data: { status: "RUNNING", attempts: { increment: 1 } } });
    if (claimed.count === 0) continue;
    try {
      const { lang, segments } = await transcribe(tool, job.videoFile);
      const profile = await db.candidateProfile.findUnique({ where: { id: job.candidateId }, select: { userId: true, videoFile: true } });
      if (profile?.videoFile !== job.videoFile) continue;
      let translations = {};
      let summary = {};
      const consent = await db.consent.findFirst({ where: { userId: profile.userId, kind: "AI_PROCESSING", revokedAt: null }, select: { id: true } });
      if (segments.length > 0 && consent && aiConfigured()) {
        const runRow = await db.aiRun.create({ data: { kind: "VIDEO_SUMMARY", subjectId: job.candidateId, status: "SKIPPED" } });
        const r = await summarizeTranscript(segments, lang);
        const u = ((r.ok ? r.usage : r.usage) ?? {}) as { input_tokens?: number; output_tokens?: number };
        await db.aiRun.update({
          where: { id: runRow.id },
          data: { status: r.ok ? "OK" : r.status, model: r.model ?? null, inputTokens: u.input_tokens ?? 0, outputTokens: u.output_tokens ?? 0, error: r.ok ? null : r.error.slice(0, 500), finishedAt: new Date() },
        });
        if (r.ok) {
          translations = r.value.translations;
          summary = r.value.summary;
        }
      }
      await db.videoTranscript.updateMany({
        where: { candidateId: job.candidateId, videoFile: job.videoFile },
        data: { status: "DONE", lang, segments, translations, summary, error: null },
      });
      done++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[transcribe]", job.candidateId, msg);
      await db.videoTranscript.updateMany({
        where: { candidateId: job.candidateId, videoFile: job.videoFile },
        data: { status: job.attempts + 1 >= MAX_ATTEMPTS ? "FAILED" : "PENDING", error: msg.slice(0, 500) },
      });
    }
  }
  console.log(JSON.stringify({ ok: true, done }));
}

main()
  .catch((e) => {
    console.error("[transcribe]", e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
