import { createHash, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { rematchFreshEmbeddings, runMatchQueue } from "@/lib/matching/live";
import { setState } from "@/lib/launch";
import { weeklyReport } from "@/lib/traffic";
import { runDueSyncs } from "@/lib/leads/sync";
import { closeExpired, purgeExpired, remindClosing, runMeetingReminders, runSavedSearchAlerts } from "@/lib/jobs";

// 주기 작업 실행 (서버 안에서만): deploy/devsrv2/ai-jobs.sh가 10분마다 127.0.0.1로 부른다.
// JOBS_SECRET이 없으면 꺼져 있다. nginx는 Host를 공개 도메인으로 넘기므로, Host가 루프백이 아닌 요청은 받지 않는다.
// (x-forwarded-for는 Next 서버가 모든 요청에 스스로 붙이므로 판단 기준이 될 수 없다)
const digest = (s: string) => createHash("sha256").update(s).digest();

export async function POST(req: Request) {
  const secret = process.env.JOBS_SECRET;
  const given = req.headers.get("x-jobs-secret") ?? "";
  const host = (req.headers.get("host") ?? "").replace(/:\d+$/, "");
  const loopback = host === "127.0.0.1" || host === "localhost" || host === "[::1]";
  if (!secret || !loopback || req.headers.has("x-real-ip") || !timingSafeEqual(digest(given), digest(secret))) {
    return new Response(null, { status: 404 });
  }
  const now = new Date();
  const reminders = await runMeetingReminders(now);
  const alerts = await runSavedSearchAlerts(now);
  const purged = await purgeExpired(now);
  const closed = await closeExpired(now);
  const closing = await remindClosing(now);
  await weeklyReport(now);
  await setState("jobs", {}); // 오픈 준비 화면이 이 시각으로 주기 작업이 도는지 본다
  // 공개 데이터 수집(Phase 9)은 몇 분 걸릴 수 있어 응답 뒤에 돌린다. 출처별 주기와 중복 실행은 안에서 확인한다
  // 즉시 매칭(Phase 11)에서 남은 공고와, 임베딩이 새로 나온 후보자
  after(async () => {
    await runMatchQueue(10).catch((e) => console.error("[live] queue", e instanceof Error ? e.message : e));
    await rematchFreshEmbeddings(now).catch((e) => console.error("[live] embeddings", e instanceof Error ? e.message : e));
  });
  after(() => runDueSyncs(now).catch((e) => console.error("[leads]", e instanceof Error ? e.message : e)));
  return Response.json({ reminders, alerts, purged, closed, closing });
}
