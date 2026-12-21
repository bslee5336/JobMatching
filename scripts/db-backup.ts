// DB 논리 백업 (pg_dump 없이). 운영 DB(embedded PostgreSQL 19)에는 pg_dump가 없어서 직접 만든다.
// 출력: gzip된 JSON Lines — 1행 머리(형식·마이그레이션 목록), 이후 { table, rows } 묶음.
// 사용: npx tsx scripts/db-backup.ts <출력 파일.jsonl.gz>   (DATABASE_URL 사용)
import "dotenv/config";
import { createWriteStream } from "node:fs";
import { createGzip } from "node:zlib";
import { once } from "node:events";
import { Client } from "pg";

const BATCH = 500;

async function main() {
  const out = process.argv[2];
  if (!out) throw new Error("사용: db-backup.ts <출력 파일>");
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const gz = createGzip();
  const file = createWriteStream(out, { mode: 0o600 });
  gz.pipe(file);
  const write = async (obj: unknown) => {
    if (!gz.write(JSON.stringify(obj) + "\n")) await once(gz, "drain");
  };
  try {
    // 한 시점의 일관된 스냅샷으로 읽는다
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const migrations = (await db.query(`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`)).rows.map((r) => r.migration_name as string);
    const tables = (
      await db.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations' ORDER BY table_name`)
    ).rows.map((r) => r.table_name as string);
    await write({ format: "kbridge-backup", version: 1, createdAt: new Date().toISOString(), migrations, tables });
    const counts: Record<string, number> = {};
    for (const t of tables) {
      counts[t] = 0;
      const cur = `c_${t.toLowerCase()}`;
      await db.query(`DECLARE ${cur} NO SCROLL CURSOR FOR SELECT row_to_json(x) AS r FROM "${t}" x`);
      for (;;) {
        const { rows } = await db.query(`FETCH ${BATCH} FROM ${cur}`);
        if (rows.length === 0) break;
        counts[t] += rows.length;
        await write({ table: t, rows: rows.map((r) => r.r) });
      }
      await db.query(`CLOSE ${cur}`);
    }
    await db.query("COMMIT");
    await write({ end: true, counts });
    gz.end();
    await once(file, "finish");
    console.log(JSON.stringify({ ok: true, tables: tables.length, rows: Object.values(counts).reduce((a, b) => a + b, 0) }));
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error("[db-backup]", e);
  process.exit(1);
});
