import { healthReport } from "@/lib/ops";

// 상태 점검 (devsrv-2 healthcheck 타이머가 호출). 외부에는 요약만 보인다 — 자세한 내용은 /admin/system
export async function GET() {
  const h = await healthReport();
  return Response.json(
    { ok: h.ok, db: h.db.ok, backupOk: h.backup.ok, backupAgeHours: h.backup.ageHours },
    { status: h.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
