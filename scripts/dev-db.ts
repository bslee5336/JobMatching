// 개발용 PostgreSQL 서버 (embedded-postgres).
// 실행: npm run db:start  — 종료: Ctrl+C
// 데이터는 .data/pg 에 영구 저장된다.
import EmbeddedPostgres from "embedded-postgres";
import path from "node:path";
import fs from "node:fs";

const PORT = Number(process.env.DEV_DB_PORT ?? 54329);
const DB_NAME = "b2c_matching";
const dataDir = path.resolve(process.cwd(), ".data/pg");

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "postgres",
    password: "postgres",
    port: PORT,
    persistent: true,
  });

  if (!fs.existsSync(path.join(dataDir, "PG_VERSION"))) {
    console.log(`[dev-db] initialising cluster in ${dataDir}`);
    await pg.initialise();
  }
  await pg.start();

  const client = pg.getPgClient();
  await client.connect();
  const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [DB_NAME]);
  await client.end();
  if (!rowCount) {
    await pg.createDatabase(DB_NAME);
    console.log(`[dev-db] created database ${DB_NAME}`);
  }

  console.log(`[dev-db] ready: postgresql://postgres:postgres@localhost:${PORT}/${DB_NAME}`);

  const shutdown = async () => {
    console.log("\n[dev-db] stopping…");
    await pg.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
