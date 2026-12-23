import "server-only";
import { db } from "@/lib/db";
import { adminIds } from "@/lib/billing";
import { lastDays, vnDay, weekStart } from "@/lib/domain/traffic";
import { setState } from "@/lib/launch";
import { notify } from "@/lib/notify";

export async function bump(keys: string[], day = vnDay()) {
  for (const key of keys) await db.$executeRaw`INSERT INTO "DailyStat" ("day", "key", "n") VALUES (${day}, ${key}, 1) ON CONFLICT ("day", "key") DO UPDATE SET "n" = "DailyStat"."n" + 1`;
}

/** 유입 경로 이름은 밖에서 오는 값이라, 하루에 쓸 수 있는 가짓수를 막는다 */
export async function safeSource(src: string) {
  const key = `src:${src}`;
  const day = vnDay();
  if (await db.dailyStat.findUnique({ where: { day_key: { day, key } }, select: { n: true } })) return key;
  return (await db.dailyStat.count({ where: { day, key: { startsWith: "src:" } } })) < 60 ? key : "src:other-site";
}

/** 공고별 조회 수 (최근 days일) */
export async function viewsOf(type: string, ids: string[], days = 30) {
  if (ids.length === 0) return new Map<string, number>();
  const pre = `view:${type}:`;
  const rows = await db.dailyStat.groupBy({ by: ["key"], where: { key: { in: ids.map((i) => pre + i) }, day: { gte: lastDays(days)[0] } }, _sum: { n: true } });
  return new Map(rows.map((r) => [r.key.slice(pre.length), r._sum.n ?? 0]));
}

/** 기간 합계: 방문 → 가입 → 이력서 → 지원 → 면접 → 확정 */
export async function trafficReport(days: number) {
  const range = lastDays(days);
  const since = new Date(`${range[0]}T00:00:00+07:00`);
  const at = { gte: since };
  const [stats, signups, orgs, cvs, applied, interviewed, hired, inquiries, signupDays] = await Promise.all([
    db.dailyStat.findMany({ where: { day: { gte: range[0] }, OR: [{ key: "visit" }, { key: { startsWith: "src:" } }, { key: { startsWith: "blocked:signup:" } }] } }),
    db.user.count({ where: { role: "CANDIDATE", createdAt: at } }),
    db.organization.count({ where: { createdAt: at } }),
    db.candidateProfile.count({ where: { cvUploadedAt: at } }),
    db.application.findMany({ where: { submittedAt: at }, distinct: ["candidateId"], select: { candidateId: true } }),
    db.applicationEvent.findMany({ where: { to: "INTERVIEW", at }, distinct: ["applicationId"], select: { applicationId: true } }),
    db.applicationEvent.findMany({ where: { to: "ACCEPTED", at }, distinct: ["applicationId"], select: { applicationId: true } }),
    db.inquiry.count({ where: { createdAt: at } }),
    db.$queryRaw<{ day: string; n: bigint }[]>`SELECT to_char("createdAt" + interval '7 hours', 'YYYY-MM-DD') AS day, count(*) AS n FROM "User" WHERE "role" = 'CANDIDATE' AND "createdAt" >= ${since} GROUP BY 1`,
  ]);
  const visits = new Map(stats.filter((s) => s.key === "visit").map((s) => [s.day, s.n]));
  const joined = new Map(signupDays.map((s) => [s.day, Number(s.n)]));
  const src = new Map<string, number>();
  for (const s of stats) if (s.key.startsWith("src:")) src.set(s.key.slice(4), (src.get(s.key.slice(4)) ?? 0) + s.n);
  return {
    daily: range.map((day) => ({ day, visits: visits.get(day) ?? 0, signups: joined.get(day) ?? 0 })),
    funnel: { visits: [...visits.values()].reduce((a, b) => a + b, 0), signups, cvs, applied: applied.length, interviewed: interviewed.length, hired: hired.length },
    sources: [...src].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
    orgs,
    inquiries,
    blocked: stats.filter((s) => s.key.startsWith("blocked:")).reduce((a, s) => a + s.n, 0),
  };
}

/** 월요일 아침(베트남 8시 이후) 한 번, 지난주 요약을 운영자에게 알린다 */
export async function weeklyReport(now = new Date()) {
  const vn = new Date(now.getTime() + 7 * 3600_000);
  if (vn.getUTCDay() !== 1 || vn.getUTCHours() < 8) return 0;
  const week = weekStart(vnDay(now));
  const sent = await db.systemState.findUnique({ where: { key: "weeklyReport" } });
  if ((sent?.value as { week?: string } | undefined)?.week === week) return 0;
  await setState("weeklyReport", { week });
  const r = await trafficReport(8);
  const last = r.daily.slice(0, 7);
  const sum = (k: "visits" | "signups") => last.reduce((a, d) => a + d[k], 0);
  await notify(await adminIds(), "WEEKLY_REPORT", { title: String(sum("visits")), n: sum("signups") }, "/admin/stats?p=7");
  return 1;
}
