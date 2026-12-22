import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { toCsv } from "@/lib/domain/csv";
import { trafficReport } from "@/lib/traffic";

// 운영 보고서 CSV: 날짜별 방문·가입 (운영자만, 합계만)
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (user?.role !== "ADMIN") return new Response(null, { status: 404 });
  const n = Number(new URL(req.url).searchParams.get("days"));
  const days = Number.isInteger(n) && n > 0 && n <= 366 ? n : 30;
  const r = await trafficReport(days);
  await db.auditLog.create({ data: { actorId: user.id, action: "STATS_EXPORTED", target: `days:${days}` } });
  const f = r.funnel;
  const csv = toCsv([["day", "visits", "candidate_signups"], ...r.daily.map((d) => [d.day, d.visits, d.signups]), [], ["total", "visits", "signups", "resumes", "applicants", "interviews", "accepted", "new_orgs", "inquiries"], ["", f.visits, f.signups, f.cvs, f.applied, f.interviewed, f.hired, r.orgs, r.inquiries], [], ["source", "visits"], ...r.sources.map((s) => [s.name, s.n])]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="kbridge-report-${r.daily.at(-1)?.day}.csv"`, "Cache-Control": "private, no-store" } });
}
