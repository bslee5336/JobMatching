/* eslint-disable @typescript-eslint/no-require-imports -- node로 바로 실행하는 CommonJS 스크립트 */
// 사용법: node q.cjs "SQL"  → JSON 행 출력
require("dotenv/config");
const { Client } = require("pg");
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  console.log(JSON.stringify((await c.query(process.argv[2])).rows));
  await c.end();
})();
