// DB 복구: db-backup.ts가 만든 파일을 '빈' DB에 넣는다.
// 순서: (1) 새 DB 만들기 (2) DATABASE_URL을 새 DB로 두고 `npx prisma migrate deploy` (3) 이 스크립트.
// 백업의 마이그레이션 목록과 대상 DB가 같아야 하고, 대상 테이블이 비어 있어야 한다(덮어쓰지 않음).
// 사용: npx tsx scripts/db-restore.ts <백업 파일.jsonl.gz> --yes
import "dotenv/config";
import { createReadStream } from "node:fs";
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { Client } from "pg";

type Head = { format: string; version: number; migrations: string[]; tables: string[] };

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file || flag !== "--yes") throw new Error("사용: db-restore.ts <백업 파일> --yes  (대상: DATABASE_URL)");
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  let head: Head | null = null;
  const counts: Record<string, number> = {};
  let ended = false;
  try {
    for await (const line of lines) {
      if (!line) continue;
      const obj = JSON.parse(line);
      if (!head) {
        if (obj.format !== "kbridge-backup" || obj.version !== 1) throw new Error("백업 형식이 아닙니다");
        head = obj as Head;
        const applied = (await db.query(`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`)).rows.map((r) => r.migration_name);
        if (JSON.stringify(applied) !== JSON.stringify(head.migrations)) throw new Error(`마이그레이션이 다릅니다. 대상: ${applied.length}개, 백업: ${head.migrations.length}개 — 같은 커밋으로 migrate deploy 후 다시 실행`);
        for (const t of head.tables) {
          const n = Number((await db.query(`SELECT count(*) AS n FROM "${t}"`)).rows[0].n);
          if (n > 0) throw new Error(`대상 DB가 비어 있지 않습니다: ${t} ${n}행`);
        }
        await db.query("BEGIN");
        // 외래 키 순서와 관계없이 넣는다 (트리거·FK 확인 끔, 이 연결에서만)
        await db.query("SET LOCAL session_replication_role = replica");
        continue;
      }
      if (obj.end) {
        for (const [t, n] of Object.entries(obj.counts as Record<string, number>)) if ((counts[t] ?? 0) !== n) throw new Error(`행 수 불일치: ${t} ${counts[t] ?? 0}/${n}`);
        ended = true;
        continue;
      }
      const t = obj.table as string;
      if (!head.tables.includes(t)) throw new Error(`알 수 없는 테이블: ${t}`);
      await db.query(`INSERT INTO "${t}" SELECT * FROM json_populate_recordset(NULL::"${t}", $1::json)`, [JSON.stringify(obj.rows)]);
      counts[t] = (counts[t] ?? 0) + obj.rows.length;
    }
    if (!head || !ended) throw new Error("백업 파일이 끝까지 쓰이지 않았습니다 (손상)");
    await db.query("COMMIT");
    console.log(JSON.stringify({ ok: true, rows: Object.values(counts).reduce((a, b) => a + b, 0) }));
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error("[db-restore]", e instanceof Error ? e.message : e);
  process.exit(1);
});
