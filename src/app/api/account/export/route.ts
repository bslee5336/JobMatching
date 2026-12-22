import { getCurrentUser } from "@/lib/auth/session";
import { exportUserData } from "@/lib/account";
import { allow } from "@/lib/ratelimit";
import { db } from "@/lib/db";

// 내 데이터 내려받기 (본인만)
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 404 });
  if (!(await allow(`export:${user.id}`, 10, 3600))) return new Response("Too many requests", { status: 429 });
  const body = JSON.stringify(await exportUserData(user.id), null, 2);
  await db.auditLog.create({ data: { actorId: user.id, action: "DATA_EXPORTED", target: `User:${user.id}` } });
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="kbridge-my-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
