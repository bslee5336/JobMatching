import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { adminIds } from "@/lib/billing";
import { notify, orgMemberIds } from "@/lib/notify";
import { aiConfigured } from "@/lib/ai/claude";
import { aiScreen } from "@/lib/ai/moderation";
import { maxRisk, ruleScreen, screenHash, type Flag, type ScreenInput } from "@/lib/domain/moderation";
import type { OppTypeCode } from "@/lib/domain/catalog";

// AD-02 공고·과정 심사.
// 게시(OPEN)할 때 규칙 검사를 바로 하고, 위험 HIGH면 공개하지 않고 REVIEW(심사 중)로 둔다.
// 그 밖에는 공개하고, 응답 뒤 AI 검사를 한다 — AI가 HIGH를 찾으면 REVIEW로 내리고, 그 밖의 신호는 운영자 큐에 남긴다.
// 운영자가 승인한 글(같은 해시)은 다시 보류하지 않는다.

type Row = { id: string; orgId: string; title: string; description: string; status: string; closesAt?: Date | null; workCountry?: string; salaryMin?: number | null; currency?: string | null };

export async function loadOppRow(kind: OppTypeCode, id: string): Promise<Row | null> {
  if (kind === "JOB") return db.jobPosting.findUnique({ where: { id }, select: { id: true, orgId: true, title: true, description: true, status: true, closesAt: true, workCountry: true, salaryMin: true, currency: true } });
  if (kind === "AGENCY_SERVICE") return db.agencyService.findUnique({ where: { id }, select: { id: true, orgId: true, title: true, description: true, status: true } });
  return db.universityProgram.findUnique({ where: { id }, select: { id: true, orgId: true, title: true, description: true, status: true, closesAt: true } });
}

/** 상태 바꾸기 (from을 주면 그 상태일 때만 — 동시에 바뀐 경우를 덮어쓰지 않는다) */
export async function setOppStatus(kind: OppTypeCode, id: string, status: string, from?: string[]) {
  const where = { id, ...(from ? { status: { in: from } } : {}) };
  const r =
    kind === "JOB"
      ? await db.jobPosting.updateMany({ where, data: { status } })
      : kind === "AGENCY_SERVICE"
        ? await db.agencyService.updateMany({ where, data: { status } })
        : await db.universityProgram.updateMany({ where, data: { status } });
  // 처음 공개된 시각 (저장 검색 새 글 알림)
  if (r.count > 0 && status === "OPEN") {
    const first = { where: { id, publishedAt: null }, data: { publishedAt: new Date() } };
    if (kind === "JOB") await db.jobPosting.updateMany(first);
    else if (kind === "AGENCY_SERVICE") await db.agencyService.updateMany(first);
    else await db.universityProgram.updateMany(first);
  }
  return r.count > 0;
}

const input = (kind: OppTypeCode, r: Row): ScreenInput => ({ type: kind, title: r.title, description: r.description, workCountry: r.workCountry, salaryMin: r.salaryMin, currency: r.currency });

async function hold(kind: OppTypeCode, r: Row) {
  const link = `/org/opportunities`;
  await notify(await orgMemberIds(r.orgId), "MOD_HOLD", { title: r.title }, link);
  await notify(await adminIds(), "MOD_QUEUE", { title: r.title }, "/admin/moderation");
}

/**
 * 게시 요청 심사. 반환: "OPEN"(공개해도 됨) | "REVIEW"(보류).
 * 호출한 쪽이 상태를 OPEN으로 바꾼 뒤 after()에서 AI 검사가 돈다.
 */
export async function screenForPublish(kind: OppTypeCode, id: string): Promise<"OPEN" | "REVIEW"> {
  const r = await loadOppRow(kind, id);
  if (!r) return "REVIEW";
  const i = input(kind, r);
  const hash = screenHash(i);
  const prev = await db.moderationReview.findUnique({ where: { oppType_oppId: { oppType: kind, oppId: id } } });
  // 운영자가 이 글 그대로 승인했으면 그대로 공개
  if (prev && prev.textHash === hash && prev.status === "APPROVED") return "OPEN";
  // 보류된 글을 고치지 않고 다시 게시하려는 경우
  if (prev && prev.textHash === hash && prev.status === "OPEN" && prev.risk === "HIGH") return "REVIEW";

  const flags = ruleScreen(i);
  const risk = maxRisk(flags);
  const status = flags.length === 0 ? "CLEAR" : "OPEN";
  await db.moderationReview.upsert({
    where: { oppType_oppId: { oppType: kind, oppId: id } },
    create: { oppType: kind, oppId: id, orgId: r.orgId, textHash: hash, risk, flags, status, aiChecked: false },
    update: { textHash: hash, risk, flags, status, aiChecked: false, note: null, reviewedById: null, reviewedAt: null },
  });
  if (risk === "HIGH") {
    await hold(kind, r);
    return "REVIEW";
  }
  if (flags.length > 0) await notify(await adminIds(), "MOD_QUEUE", { title: r.title }, "/admin/moderation");
  scheduleAiScreen(kind, id, hash);
  return "OPEN";
}

/** 게시 중인 글을 고쳤을 때: 내용이 바뀌었으면 다시 심사 (HIGH면 REVIEW로 내림) */
export async function rescreenAfterEdit(kind: OppTypeCode, id: string) {
  const r = await loadOppRow(kind, id);
  if (!r || r.status !== "OPEN") return;
  const prev = await db.moderationReview.findUnique({ where: { oppType_oppId: { oppType: kind, oppId: id } } });
  if (prev && prev.textHash === screenHash(input(kind, r))) return;
  const next = await screenForPublish(kind, id);
  if (next === "REVIEW") await setOppStatus(kind, id, "REVIEW", ["OPEN"]);
}

function scheduleAiScreen(kind: OppTypeCode, id: string, hash: string) {
  if (!aiConfigured()) return;
  const job = () => runAiScreen(kind, id, hash).catch((e) => console.error("[moderation] ai", e instanceof Error ? e.message : e));
  try {
    after(job);
  } catch {
    void job();
  }
}

export async function runAiScreen(kind: OppTypeCode, id: string, hash: string) {
  const r = await loadOppRow(kind, id);
  if (!r) return;
  const i = input(kind, r);
  if (screenHash(i) !== hash) return; // 그 사이 고쳐졌다 — 새 심사가 따로 돈다
  const ai = await aiScreen(i, `${kind}:${id}`);
  if (ai === null) return;
  const prev = await db.moderationReview.findUnique({ where: { oppType_oppId: { oppType: kind, oppId: id } } });
  if (!prev || prev.textHash !== hash || prev.status === "APPROVED" || prev.status === "REMOVED") return;
  const flags = [...((prev.flags as Flag[]) ?? []).filter((f) => f.source === "RULES"), ...ai];
  const risk = maxRisk(flags);
  await db.moderationReview.update({ where: { id: prev.id }, data: { flags, risk, aiChecked: true, status: flags.length ? "OPEN" : "CLEAR" } });
  if (risk === "HIGH" && prev.risk !== "HIGH") {
    if (await setOppStatus(kind, id, "REVIEW", ["OPEN"])) await hold(kind, r);
  } else if (ai.length > 0 && prev.status === "CLEAR") {
    await notify(await adminIds(), "MOD_QUEUE", { title: r.title }, "/admin/moderation");
  }
}
