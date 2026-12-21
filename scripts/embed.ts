// 임베딩 계산 작업 (chaohan-ai.timer가 10분마다 실행, 개발: npx tsx scripts/embed.ts)
// 글이 바뀐 것만 다시 계산한다(textHash). 모델은 처음 한 번 Hugging Face에서 받아 DATA_DIR/models에 둔다.
import "dotenv/config";
import path from "node:path";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  EMBED_DIM,
  EMBED_MODEL,
  candidateEmbedText,
  jobEmbedText,
  programEmbedText,
  serviceEmbedText,
  textHash,
  toBytes,
  type EmbedEntity,
} from "../src/lib/matching/embedding";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
const BATCH = 16;

type Item = { entityType: EmbedEntity; entityId: string; text: string };

async function collect(): Promise<Item[]> {
  const [cands, jobs, progs, svcs] = await Promise.all([
    db.candidateProfile.findMany({ where: { user: { status: "ACTIVE" } }, include: { jobPreference: true, studyPreference: true } }),
    db.jobPosting.findMany({ where: { status: "OPEN" } }),
    db.universityProgram.findMany({ where: { status: "OPEN" } }),
    db.agencyService.findMany({ where: { status: "OPEN" } }),
  ]);
  return [
    ...cands.map((c) => ({ entityType: "CANDIDATE" as const, entityId: c.id, text: candidateEmbedText(c) })),
    ...jobs.map((j) => ({ entityType: "JOB" as const, entityId: j.id, text: jobEmbedText(j) })),
    ...progs.map((p) => ({ entityType: "UNIV_PROGRAM" as const, entityId: p.id, text: programEmbedText(p) })),
    ...svcs.map((s) => ({ entityType: "AGENCY_SERVICE" as const, entityId: s.id, text: serviceEmbedText(s) })),
  ];
}

async function main() {
  const items = await collect();
  const existing = new Map((await db.embedding.findMany({ where: { model: EMBED_MODEL }, select: { entityType: true, entityId: true, textHash: true } })).map((e) => [`${e.entityType}:${e.entityId}`, e.textHash]));
  const todo = items.filter((i) => existing.get(`${i.entityType}:${i.entityId}`) !== textHash(i.text));

  // 없어진(마감·삭제) 대상의 임베딩 정리
  const alive = new Set(items.map((i) => `${i.entityType}:${i.entityId}`));
  const stale = [...existing.keys()].filter((k) => !alive.has(k));
  for (const k of stale) {
    const [entityType, entityId] = k.split(":");
    await db.embedding.deleteMany({ where: { entityType, entityId } });
  }

  if (todo.length === 0) {
    console.log(JSON.stringify({ ok: true, embedded: 0, removed: stale.length, total: items.length }));
    return;
  }

  // 무거운 모델은 할 일이 있을 때만 불러온다
  const { pipeline, env } = await import("@huggingface/transformers");
  env.cacheDir = path.join(path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data")), "models");
  env.allowLocalModels = true;
  const extract = await pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });

  let done = 0;
  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    const out = await extract(
      batch.map((b) => b.text),
      { pooling: "mean", normalize: true },
    );
    const data = out.data as Float32Array;
    for (let k = 0; k < batch.length; k++) {
      const vec = data.subarray(k * EMBED_DIM, (k + 1) * EMBED_DIM);
      const b = batch[k];
      const row = { model: EMBED_MODEL, textHash: textHash(b.text), vector: toBytes(vec) };
      await db.embedding.upsert({ where: { entityType_entityId: { entityType: b.entityType, entityId: b.entityId } }, create: { entityType: b.entityType, entityId: b.entityId, ...row }, update: row });
      done++;
    }
  }
  console.log(JSON.stringify({ ok: true, embedded: done, removed: stale.length, total: items.length }));
}

main()
  .catch(async (e) => {
    console.error("[embed]", e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
