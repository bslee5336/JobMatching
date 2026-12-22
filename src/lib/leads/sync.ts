import "server-only";
import { db } from "@/lib/db";
import { adminIds } from "@/lib/billing";
import { notify } from "@/lib/notify";
import { recordError } from "@/lib/ops";
import { LEAD_SOURCES, STALE_RUN_MS, normalizeBizNo, normalizeName, statusAfterSync, syncDue, type LeadInput, type LeadSource } from "@/lib/domain/leads";
import { FETCHERS, fillForeignStudents, sourceReady } from "./sources";

/** 동시에 두 번 돌지 않게 출처별로 실행 기록을 하나만 연다. 이미 도는 중이면 null */
async function claim(source: LeadSource, now: Date) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`lead-sync:${source}`}))`;
    const running = await tx.syncRun.findFirst({ where: { source, status: "RUNNING" }, orderBy: { startedAt: "desc" } });
    if (running && now.getTime() - running.startedAt.getTime() < STALE_RUN_MS) return null;
    if (running) await tx.syncRun.updateMany({ where: { source, status: "RUNNING" }, data: { status: "ERROR", error: "interrupted", finishedAt: now } });
    return tx.syncRun.create({ data: { source, startedAt: now } });
  });
}

/** 가입한 기관과 자동 연결: 공고는 사업자번호, 대학은 이름(본·분교 이름까지 같을 때) */
async function orgMatcher() {
  const orgs = await db.organization.findMany({ where: { type: { in: ["COMPANY", "UNIVERSITY"] }, verifyStatus: "VERIFIED" }, select: { id: true, type: true, bizRegNo: true, nameKo: true } });
  const byBiz = new Map(orgs.filter((o) => o.type === "COMPANY" && normalizeBizNo(o.bizRegNo).length === 10).map((o) => [normalizeBizNo(o.bizRegNo), o.id]));
  const byName = new Map(orgs.filter((o) => o.type === "UNIVERSITY").map((o) => [normalizeName(o.nameKo), o.id]));
  return (l: LeadInput) => (l.kind === "JOB" && l.bizRegNo ? byBiz.get(l.bizRegNo) : l.kind === "UNIVERSITY" ? byName.get(normalizeName(l.title)) : undefined) ?? null;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** jsonb는 키 순서를 바꾸므로 정렬해서 비교 */
const canon = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)));

export async function storeLeads(source: LeadSource, leads: LeadInput[], now = new Date()) {
  const match = await orgMatcher();
  const unique = [...new Map(leads.map((l) => [l.externalId, l])).values()];
  const existing = new Map(
    (await db.externalLead.findMany({ where: { source, externalId: { in: unique.map((l) => l.externalId) } } })).map((e) => [e.externalId, e]),
  );
  const fresh = [];
  let updated = 0;
  for (const l of unique) {
    const row = {
      kind: l.kind,
      title: l.title,
      orgName: l.orgName ?? null,
      nameEn: l.nameEn ?? null,
      country: l.country ?? null,
      region: l.region ?? null,
      bizRegNo: l.bizRegNo ?? null,
      url: l.url ?? null,
      closesAt: l.closesAt ?? null,
      publishedAt: l.publishedAt ?? null,
      data: canon(l.data),
    };
    const prev = existing.get(l.externalId);
    const orgId = prev?.orgId ?? match(l);
    if (!prev) {
      // 이미 마감된 글은 새로 넣지 않는다
      if (l.closesAt && l.closesAt < now) continue;
      fresh.push({ ...row, source, externalId: l.externalId, orgId, firstSeenAt: now, lastSeenAt: now, status: l.kind === "UNIVERSITY" && orgId ? "JOINED" : "NEW" });
      continue;
    }
    const status = l.kind === "UNIVERSITY" && orgId && prev.status === "NEW" ? "JOINED" : statusAfterSync(prev, l, now);
    const changed = status !== prev.status || orgId !== prev.orgId || Object.entries(row).some(([k, v]) => !same(k === "data" ? canon(prev.data as object) : prev[k as keyof typeof prev], v));
    if (!changed) continue;
    // 수집하는 사이 운영자가 처리했으면(상태가 바뀌었으면) 덮어쓰지 않는다
    const r = await db.externalLead.updateMany({ where: { id: prev.id, status: prev.status }, data: { ...row, orgId, status, lastSeenAt: now } });
    updated += r.count;
  }
  let created = 0;
  for (let i = 0; i < fresh.length; i += 500) created += (await db.externalLead.createMany({ data: fresh.slice(i, i + 500), skipDuplicates: true })).count;
  await db.externalLead.updateMany({ where: { source, externalId: { in: unique.map((l) => l.externalId) } }, data: { lastSeenAt: now } });
  return { fetched: unique.length, created, updated };
}

/** 마감일이 지났거나, 마감일 없이 30일 넘게 다시 보이지 않은 공고·소식을 내린다 */
export async function expireLeads(now = new Date()) {
  const r = await db.externalLead.updateMany({
    where: {
      kind: { in: ["JOB", "NEWS"] },
      status: { in: ["NEW", "APPROVED", "INVITED"] },
      OR: [{ closesAt: { lt: now } }, { closesAt: null, lastSeenAt: { lt: new Date(now.getTime() - 30 * 86400_000) } }],
    },
    data: { status: "EXPIRED" },
  });
  return r.count;
}

export async function runSync(source: LeadSource): Promise<"OK" | "ERROR" | "BUSY" | "NOT_READY"> {
  if (!(await sourceReady(source))) return "NOT_READY";
  const now = new Date();
  const run = await claim(source, now);
  if (!run) return "BUSY";
  try {
    const stats = await storeLeads(source, await FETCHERS[source](), now);
    if (source === "ACADEMYINFO") await fillForeignStudents();
    const expired = await expireLeads(now);
    await db.syncRun.update({ where: { id: run.id }, data: { status: "OK", ...stats, expired, finishedAt: new Date() } });
    // 새 공고·소식만 알린다 (대학·기업 기본 목록은 조용히 채운다)
    if (stats.created > 0 && source !== "ACADEMYINFO" && source !== "KOTRA") await notify(await adminIds(), "LEADS_NEW", { n: stats.created }, `/admin/leads?kind=${source === "WORK24" ? "JOB" : "NEWS"}`);
    return "OK";
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    await db.syncRun.update({ where: { id: run.id }, data: { status: "ERROR", error: message, finishedAt: new Date() } });
    await recordError("JOB", `lead sync ${source}: ${message}`, { route: `lead-sync/${source}` });
    return "ERROR";
  }
}

export async function lastRuns(source: LeadSource) {
  const [last, ok] = await Promise.all([
    db.syncRun.findFirst({ where: { source }, orderBy: { startedAt: "desc" } }),
    db.syncRun.findFirst({ where: { source, status: "OK" }, orderBy: { startedAt: "desc" } }),
  ]);
  return { last, ok };
}

/** 주기 작업: 차례가 된 출처만 돌린다 */
export async function runDueSyncs(now = new Date()) {
  await expireLeads(now);
  await db.syncRun.deleteMany({ where: { startedAt: { lt: new Date(now.getTime() - 90 * 86400_000) } } });
  for (const s of LEAD_SOURCES) {
    const { last, ok } = await lastRuns(s);
    if (syncDue(s, ok?.startedAt ?? null, last, now)) await runSync(s);
  }
}
