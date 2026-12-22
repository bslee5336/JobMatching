"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { getCurrentUser } from "@/lib/auth/session";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { notify, orgMemberIds } from "@/lib/notify";
import { appUrl, hashToken, newToken } from "@/lib/tokens";
import { JOB_CATEGORIES, isOneOf } from "@/lib/domain/catalog";
import { LEAD_ACTIONS, LEAD_INVITE_DAYS, LEAD_SOURCES, leadActions, matchSchools, parseSchoolList, safeUrl, type LeadAction } from "@/lib/domain/leads";
import { draftFromLead } from "@/lib/leads/draft";
import { getPublicUrl } from "@/lib/leads/http";
import { parseFeed } from "@/lib/leads/parse";
import { runSync } from "@/lib/leads/sync";

// Phase 9: 공개 데이터 검수 — 운영자만. 수집된 항목은 여기서 처리하기 전까지 공개되지 않는다.

async function admin() {
  const me = await getCurrentUser();
  return me?.role === "ADMIN" ? me : null;
}

const audit = (actorId: string, action: string, target: string, meta?: object) => db.auditLog.create({ data: { actorId, action, target, meta } });

export type LeadState = { error?: "forbidden" | "stale" | "category" | "orgInactive"; done?: LeadAction; link?: string; message?: string } | undefined;

export async function reviewLead(_prev: LeadState, fd: FormData): Promise<LeadState> {
  const me = await admin();
  if (!me) return { error: "forbidden" };
  const action = fd.get("action");
  const lead = await db.externalLead.findUnique({ where: { id: String(fd.get("id") ?? "") }, include: { org: { select: { id: true, verifyStatus: true, type: true } } } });
  // 오래된 화면에서 누른 처리(이미 마감·제외된 항목)는 거절한다
  if (!lead || !isOneOf(LEAD_ACTIONS, action) || !leadActions(lead).includes(action)) return { error: "stale" };
  const where = { id: lead.id, status: lead.status, orgId: lead.orgId, title: lead.title };
  const reviewed = { reviewedAt: new Date(), reviewedById: me.id };
  const target = `ExternalLead:${lead.id}`;

  if (action === "DRAFT") {
    const category = fd.get("category");
    if (!isOneOf(JOB_CATEGORIES, category)) return { error: "category" };
    const org = lead.org;
    if (!org || org.type !== "COMPANY" || !["VERIFIED", "PENDING"].includes(org.verifyStatus)) return { error: "orgInactive" };
    const job = await db.$transaction(async (tx) => {
      const r = await tx.externalLead.updateMany({ where, data: { ...reviewed, status: "JOINED" } });
      return r.count === 0 ? null : tx.jobPosting.create({ data: draftFromLead(lead, org.id, category) });
    });
    if (!job) return { error: "stale" };
    await audit(me.id, "LEAD_DRAFT", target, { jobId: job.id });
    await notify(await orgMemberIds(org.id), "LEAD_DRAFT", { title: job.title }, "/org/opportunities");
    refresh();
    return { done: action };
  }

  if (action === "INVITE") {
    const token = newToken();
    const r = await db.externalLead.updateMany({
      where,
      // 이미 공개한 공고는 공개를 유지한 채 링크만 만든다
      data: { ...reviewed, status: lead.status === "APPROVED" ? "APPROVED" : "INVITED", inviteTokenHash: hashToken(token), inviteExpiresAt: new Date(Date.now() + LEAD_INVITE_DAYS * 86400_000) },
    });
    if (r.count === 0) return { error: "stale" };
    await audit(me.id, "LEAD_INVITED", target);
    const l = String(fd.get("lang") ?? "");
    const lang = isLocale(l) ? l : defaultLocale;
    const t = (await getDictionary(lang)).leads;
    const link = `${appUrl()}/${lang}/signup?lead=${token}`;
    // refresh 하지 않는다: 이 카드가 목록에서 빠지면 한 번만 보이는 링크도 함께 사라진다
    return { done: action, link, message: fill(lead.kind === "JOB" ? t.inviteMessageJob : t.inviteMessageOrg, { org: lead.orgName ?? lead.title, title: lead.title, link, days: LEAD_INVITE_DAYS }) };
  }

  const status = action === "APPROVE" ? "APPROVED" : action === "DISMISS" ? "DISMISSED" : "NEW";
  // 제외하면 보냈던 등록 요청 링크도 못 쓰게 한다
  const r = await db.externalLead.updateMany({ where, data: { ...reviewed, status, ...(action === "DISMISS" ? { inviteTokenHash: null, inviteExpiresAt: null } : {}) } });
  if (r.count === 0) return { error: "stale" };
  await audit(me.id, `LEAD_${status}`, target);
  refresh();
  return { done: action };
}

/** 지금 가져오기: 응답 뒤에 돌고, 결과는 실행 기록에 남는다 */
export async function syncNow(fd: FormData) {
  const me = await admin();
  const source = fd.get("source");
  if (!me || !isOneOf(LEAD_SOURCES, source)) return;
  await audit(me.id, "LEAD_SYNC", `LeadSource:${source}`);
  after(() => runSync(source).then(() => undefined, (e) => console.error("[leads]", e instanceof Error ? e.message : e)));
  refresh();
}

export type FeedState = { error?: "forbidden" | "invalid" | "duplicate" | "unreadable" | "limit"; detail?: string; ok?: number } | undefined;

const FeedInput = z.object({ name: z.string().trim().min(1).max(100), url: z.string().trim().max(2000), keywords: z.string().max(500) });

/** 피드 등록: 저장 전에 한 번 읽어 보고 읽을 수 없으면 거절한다 */
export async function addFeed(_prev: FeedState, fd: FormData): Promise<FeedState> {
  const me = await admin();
  if (!me) return { error: "forbidden" };
  const p = FeedInput.safeParse(Object.fromEntries(fd));
  const url = p.success ? safeUrl(p.data.url) : null;
  if (!p.success || !url) return { error: "invalid" };
  if ((await db.feedSource.count()) >= 50) return { error: "limit" };
  const keywords = p.data.keywords.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 20);
  let n: number;
  try {
    n = parseFeed(await getPublicUrl(url), { name: p.data.name, keywords }).length;
  } catch (e) {
    return { error: "unreadable", detail: e instanceof Error ? e.message : undefined };
  }
  try {
    const f = await db.feedSource.create({ data: { name: p.data.name, url, keywords } });
    await audit(me.id, "FEED_ADDED", `FeedSource:${f.id}`, { url });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: "duplicate" };
    throw e;
  }
  refresh();
  return { ok: n };
}

export async function updateFeed(fd: FormData) {
  const me = await admin();
  if (!me) return;
  const id = String(fd.get("id") ?? "");
  if (fd.get("op") === "delete") await db.feedSource.deleteMany({ where: { id } });
  else await db.feedSource.updateMany({ where: { id }, data: { active: fd.get("op") === "on" } });
  await audit(me.id, "FEED_UPDATED", `FeedSource:${id}`, { op: String(fd.get("op") ?? "") });
  refresh();
}

export type IeqasState = { error?: "forbidden" | "empty" | "noSchools" | "noMatch"; matched?: number; unmatched?: string[] } | undefined;

/**
 * 교육국제화역량 인증대학 명단 반영. 공식 API가 없어 교육부 발표 명단을 붙여 넣는다.
 * 고른 과정(학위·어학연수)의 표시를 이 명단으로 통째로 바꾼다 — 인증이 끝난 학교가 남지 않게.
 */
export async function importIeqas(_prev: IeqasState, fd: FormData): Promise<IeqasState> {
  const me = await admin();
  if (!me) return { error: "forbidden" };
  const names = parseSchoolList(String(fd.get("list") ?? "").slice(0, 50_000));
  if (names.length === 0) return { error: "empty" };
  const field = fd.get("track") === "LANG" ? "ieqasLang" : "ieqasDegree";
  const schools = await db.externalLead.findMany({ where: { kind: "UNIVERSITY" }, select: { id: true, title: true, orgName: true } });
  if (schools.length === 0) return { error: "noSchools" };
  const { ids, unmatched } = matchSchools(names, schools.map((s) => ({ id: s.id, title: s.title, baseName: s.orgName ?? s.title })));
  if (ids.length === 0) return { error: "noMatch", unmatched };
  await db.$transaction(async (tx) => {
    await tx.externalLead.updateMany({ where: { kind: "UNIVERSITY", id: { notIn: ids } }, data: { [field]: false } });
    await tx.externalLead.updateMany({ where: { id: { in: ids } }, data: { [field]: true } });
    // 가입한 대학의 인증 표시도 맞춘다
    const linked = await tx.externalLead.findMany({ where: { kind: "UNIVERSITY", orgId: { not: null } }, select: { orgId: true, ieqasDegree: true, ieqasLang: true } });
    for (const l of linked) await tx.organization.update({ where: { id: l.orgId! }, data: { ieqasCertified: l.ieqasDegree || l.ieqasLang } });
    await tx.auditLog.create({ data: { actorId: me.id, action: "IEQAS_IMPORTED", target: `ExternalLead:${field}`, meta: { matched: ids.length, unmatched: unmatched.length } } });
  });
  refresh();
  return { matched: ids.length, unmatched };
}
