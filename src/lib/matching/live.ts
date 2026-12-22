import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { getCandidateProfile } from "@/lib/candidate";
import { OPP_SLUG, type OppTypeCode } from "@/lib/domain/catalog";
import { evaluate, getOpportunity, type AnyOpportunity } from "@/lib/opportunities";
import { notify, orgMemberIds } from "@/lib/notify";
import { allow } from "@/lib/ratelimit";
import { allPublicOpportunities, latestMatches, runCandidateMatching, runOrgMatching, toMatchInput, toOppInput } from "./engine";
import { prefilterScore, ruleGaps, ruleReasons } from "./features";
import { similarities } from "./vectors";

// 즉시 매칭 (Phase 11)
// - 후보자가 이력서·프로필·성적을 바꾸면: 추천을 다시 계산하고, 맞는 공고를 낸 기관의 추천 목록에도 넣는다.
// - 공고가 게시되면: 기관의 추천 후보자를 계산하고, 잘 맞는 후보자의 추천 목록에도 넣고 알린다.
// AI 전체 재순위는 공고마다 6시간에 한 번까지. 그 사이 들어온 후보자는 규칙 점수로 먼저 넣는다.

const QUEUE_MIN = 60;
const NOTIFY_MIN = 70;
const FULL_RUN_GAP_MS = 6 * 3600_000;

const log = (where: string) => (e: unknown) => console.error(`[live] ${where}`, e instanceof Error ? e.message : e);

/** 응답을 보낸 뒤 실행한다 (실패해도 저장에는 영향 없음) */
export function afterCandidateChange(userId: string, candidateId: string) {
  after(async () => {
    await runCandidateMatching(userId).catch(log("candidate"));
    await shareWithOrgs(candidateId);
  });
}

export function afterOppChange(kind: OppTypeCode, id: string, published: boolean) {
  after(() => refreshOpportunity(kind, id, published).catch(log("opportunity")));
}

async function activeProfile(candidateId: string) {
  const c = await db.candidateProfile.findUnique({ where: { id: candidateId }, select: { userId: true, searchable: true, user: { select: { status: true, locale: true } } } });
  if (!c || c.user.status !== "ACTIVE") return null;
  const profile = await getCandidateProfile(c.userId);
  return profile ? { profile, userId: c.userId, searchable: c.searchable, input: toMatchInput(profile, c.user.locale) } : null;
}

type Active = NonNullable<Awaited<ReturnType<typeof activeProfile>>>;

function pair(c: Active, opp: AnyOpportunity, similarity: number | null) {
  const verdict = evaluate(c.input, opp);
  if (verdict.status === "INELIGIBLE") return null;
  const oppInput = toOppInput(opp);
  const { score } = prefilterScore(c.input, oppInput, verdict, similarity);
  return { ruleStatus: verdict.status, prefilterScore: score, score: Math.round(score), source: "RULES", reasons: ruleReasons(c.input, oppInput, verdict), gaps: ruleGaps(verdict) };
}

/** 이미 계산된 추천 목록(runId)에 한 쌍을 끼워 넣는다 */
async function put(direction: "TO_CANDIDATE" | "TO_ORG", candidateId: string, opp: AnyOpportunity, runId: string, data: NonNullable<ReturnType<typeof pair>>) {
  const row = { orgId: opp.data.org.id, runId, ...data };
  const key = { direction, candidateId, oppType: opp.type, oppId: opp.data.id };
  await db.match.upsert({ where: { direction_candidateId_oppType_oppId: key }, create: { ...key, ...row }, update: row });
}

/** 바뀐 후보자를 맞는 기업·대학 공고에 알린다 */
export async function shareWithOrgs(candidateId: string) {
  try {
    const c = await activeProfile(candidateId);
    if (!c || !c.searchable) return;
    const opps = (await allPublicOpportunities()).filter((o) => o.type !== "AGENCY_SERVICE");
    const sim = await similarities({ type: "CANDIDATE", id: candidateId }, opps.map((o) => ({ type: o.type, id: o.data.id })));
    const gone: string[] = [];
    const fits: { opp: AnyOpportunity; score: number }[] = [];
    for (const opp of opps) {
      const p = pair(c, opp, sim.get(`${opp.type}:${opp.data.id}`) ?? null);
      if (!p) gone.push(opp.data.id);
      else if (p.prefilterScore >= QUEUE_MIN) fits.push({ opp, score: p.prefilterScore });
    }
    // 더는 요건에 맞지 않는 공고의 추천 목록에서는 뺀다
    if (gone.length) await db.match.deleteMany({ where: { direction: "TO_ORG", candidateId, oppId: { in: gone } } });
    fits.sort((a, b) => b.score - a.score);
    for (const { opp } of fits.slice(0, 15)) {
      const key = { oppType: opp.type, oppId: opp.data.id };
      await db.matchQueue.upsert({ where: { oppType_oppId: key }, create: { ...key, candidateIds: [candidateId] }, update: { candidateIds: { push: candidateId } } });
    }
    await runMatchQueue(5);
  } catch (e) {
    log("share")(e);
  }
}

/** 대기 중인 공고를 처리한다 (바로 5건, 나머지는 주기 작업이 이어서) */
export async function runMatchQueue(limit = 10) {
  let done = 0;
  for (const row of await db.matchQueue.findMany({ orderBy: { createdAt: "asc" }, take: limit })) {
    // 동시에 두 곳에서 처리하지 않게 먼저 지운 쪽만 진행한다
    const claimed = await db.matchQueue.deleteMany({ where: { id: row.id, candidateIds: { equals: row.candidateIds } } });
    if (claimed.count === 0) continue;
    await refreshForCandidates(row.oppType, row.oppId, [...new Set(row.candidateIds)]).catch(log(`queue ${row.oppType}:${row.oppId}`));
    done++;
  }
  return done;
}

async function refreshForCandidates(kind: OppTypeCode, oppId: string, candidateIds: string[]) {
  const opp = await getOpportunity(kind, oppId, true);
  if (!opp) return;
  const before = await latestMatches({ direction: "TO_ORG", oppType: kind, oppId });
  const known = new Set(before.matches.map((m) => m.candidateId));
  if (!before.run || Date.now() - before.run.startedAt.getTime() > FULL_RUN_GAP_MS) await runOrgMatching(opp);
  else {
    const sim = await similarities({ type: kind, id: oppId }, candidateIds.map((id) => ({ type: "CANDIDATE" as const, id })));
    for (const id of candidateIds) {
      const c = await activeProfile(id);
      const p = c?.searchable ? pair(c, opp, sim.get(`CANDIDATE:${id}`) ?? null) : null;
      if (p) await put("TO_ORG", id, opp, before.run.id, p);
    }
  }
  const now = await latestMatches({ direction: "TO_ORG", oppType: kind, oppId });
  const fresh = now.matches.filter((m) => candidateIds.includes(m.candidateId) && !known.has(m.candidateId) && m.score >= NOTIFY_MIN);
  // 처음 계산하는 공고는 '새 후보자'가 아니라 목록 전체가 새것이므로 그대로 알린다. 공고마다 6시간에 한 번까지
  if (fresh.length > 0 && (await allow(`matchnote:o:${oppId}`, 1, FULL_RUN_GAP_MS / 1000))) {
    await notify(await orgMemberIds(opp.data.org.id), "MATCH_ORG_NEW", { title: opp.data.title, n: fresh.length }, `/org/opportunities/${oppId}/matches`);
  }
}

/** 게시·수정된 공고: 기관 추천을 계산하고, 새로 게시됐으면 잘 맞는 후보자에게도 전한다 */
export async function refreshOpportunity(kind: OppTypeCode, id: string, published: boolean) {
  const opp = await getOpportunity(kind, id, true);
  if (!opp) return;
  await runOrgMatching(opp);
  if (!published) return;
  const { matches } = await latestMatches({ direction: "TO_ORG", oppType: kind, oppId: id });
  for (const m of matches.filter((x) => x.score >= NOTIFY_MIN)) {
    const c = await activeProfile(m.candidateId);
    if (!c) continue;
    const mine = await latestMatches({ direction: "TO_CANDIDATE", candidateId: m.candidateId });
    // 추천을 한 번도 받지 않은 사람은 목록이 없으므로 새로 계산한다
    if (!mine.run) await runCandidateMatching(c.userId);
    else if (!mine.matches.some((x) => x.oppId === id)) {
      const p = pair(c, opp, null);
      if (p) await put("TO_CANDIDATE", m.candidateId, opp, mine.run.id, p);
    }
    if (await allow(`matchnote:c:${m.candidateId}`, 2, 86400)) await notify([c.userId], "MATCH_NEW", { title: opp.data.title }, `/opportunities/${OPP_SLUG[kind]}/${id}`);
  }
}

/**
 * 임베딩(10분마다 계산)이 새로 나온 후보자의 규칙 기반 추천을 다시 계산한다 — 이력서 내용이 의미 유사도로 반영된다.
 * AI가 순위를 매긴 추천은 그대로 둔다.
 */
export async function rematchFreshEmbeddings(now = new Date()) {
  const rows = await db.embedding.findMany({ where: { entityType: "CANDIDATE", updatedAt: { gte: new Date(now.getTime() - 30 * 60_000) } }, select: { entityId: true, updatedAt: true }, take: 50 });
  let n = 0;
  for (const r of rows) {
    const { run } = await latestMatches({ direction: "TO_CANDIDATE", candidateId: r.entityId });
    if (!run || run.status === "OK" || run.startedAt > r.updatedAt) continue;
    const c = await activeProfile(r.entityId);
    if (!c) continue;
    await runCandidateMatching(c.userId);
    n++;
  }
  return n;
}
