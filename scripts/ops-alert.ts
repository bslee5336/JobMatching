// 운영 경고 기록 (앱이 멈췄을 때도 쓸 수 있게 DB에 직접 쓴다). 같은 경고는 묶고, 하루 한 번만 운영자에게 알린다.
// 사용: npx tsx scripts/ops-alert.ts "메시지"
import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { Client } from "pg";

async function main() {
  const message = (process.argv[2] ?? "").slice(0, 2000);
  if (!message) throw new Error("메시지가 필요합니다");
  const fingerprint = createHash("sha1").update(`HEALTH||${message.replace(/\d+/g, "<n>")}`).digest("hex");
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const id = "c" + randomBytes(12).toString("hex");
    const { rows } = await db.query(
      `INSERT INTO "ErrorLog" (id, fingerprint, kind, message) VALUES ($1, $2, 'HEALTH', $3)
       ON CONFLICT (fingerprint) DO UPDATE SET count = "ErrorLog".count + 1, "lastAt" = now(), message = EXCLUDED.message
       RETURNING id, "notifiedAt"`,
      [id, fingerprint, message],
    );
    const row = rows[0];
    if (!row.notifiedAt || Date.now() - new Date(row.notifiedAt).getTime() > 86400_000) {
      await db.query(`UPDATE "ErrorLog" SET "notifiedAt" = now() WHERE id = $1`, [row.id]);
      const admins = (await db.query(`SELECT id FROM "User" WHERE role = 'ADMIN'`)).rows;
      for (const a of admins) {
        await db.query(`INSERT INTO "Notification" (id, "userId", kind, params, link) VALUES ($1, $2, 'SYSTEM_ALERT', $3, '/admin/system')`, [
          "c" + randomBytes(12).toString("hex"),
          a.id,
          JSON.stringify({ title: `HEALTH: ${message.slice(0, 120)}` }),
        ]);
      }
    }
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error("[ops-alert]", e instanceof Error ? e.message : e);
  process.exit(1);
});
