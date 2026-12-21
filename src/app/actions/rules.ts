"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { profileInclude, toCandidateFacts } from "@/lib/candidate";
import { allPublicOpportunities } from "@/lib/matching/engine";
import { ensurePolicy, policy } from "@/lib/rules";
import { changedFields, parsePolicy, policyFromForm, RulePolicySchema, type RulePolicy } from "@/lib/domain/rulePolicy";
import { policyImpact, type Impact, type ImpactOpp } from "@/lib/domain/ruleImpact";

export type RulesState =
  | { error: string; v: number }
  | { preview: { changed: string[]; impact: Impact; json: string }; v: number }
  | { saved: number; v: number }
  | undefined;

async function admin() {
  const me = await getCurrentUser();
  return me?.role === "ADMIN" ? me : null;
}

/** 1단계: 폼 값 검증 + 영향 미리보기 (저장하지 않음) */
export async function previewRules(_prev: RulesState, formData: FormData): Promise<RulesState> {
  if (!(await admin())) return { error: "forbidden", v: Date.now() };
  await ensurePolicy(true);
  const r = policyFromForm(
    (k) => (formData.get(k) as string | null) ?? null,
    (k) => formData.getAll(k).map(String),
  );
  if (!r.ok) return { error: `field:${r.field}`, v: Date.now() };
  const before = policy();
  const changed = changedFields(before, r.policy);
  if (changed.length === 0) return { error: "noChange", v: Date.now() };

  const [profiles, opps] = await Promise.all([
    db.candidateProfile.findMany({ where: { user: { status: "ACTIVE" } }, include: { ...profileInclude, user: { select: { locale: true } } }, take: 2000 }),
    allPublicOpportunities(),
  ]);
  const facts = profiles.map((p) => toCandidateFacts(p, p.user.locale));
  const items: ImpactOpp[] = opps.map((o) => ({ type: o.type, id: o.data.id, title: o.data.title, data: o.data }) as ImpactOpp);
  return { preview: { changed, impact: policyImpact(facts, items, before, r.policy), json: JSON.stringify(r.policy) }, v: Date.now() };
}

async function activate(p: RulePolicy, note: string, actorId: string, action: string) {
  const v = await db.$transaction(async (tx) => {
    const last = await tx.rulePolicy.findFirst({ orderBy: { version: "desc" }, select: { version: true } });
    const version = (last?.version ?? 0) + 1;
    await tx.rulePolicy.updateMany({ where: { active: true }, data: { active: false } });
    await tx.rulePolicy.create({ data: { version, params: p, note: note.slice(0, 300), active: true, createdById: actorId } });
    await tx.auditLog.create({ data: { actorId, action, target: `RulePolicy:v${version}`, meta: { note: note.slice(0, 300) } } });
    return version;
  });
  await ensurePolicy(true);
  return v;
}

/** 2단계: 미리보기에서 확인한 값 그대로 저장 (새 버전, 즉시 적용) */
export async function saveRules(_prev: RulesState, formData: FormData): Promise<RulesState> {
  const me = await admin();
  if (!me) return { error: "forbidden", v: Date.now() };
  const note = String(formData.get("note") ?? "").trim();
  if (note.length < 3) return { error: "note", v: Date.now() };
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(formData.get("json") ?? ""));
  } catch {
    return { error: "invalid", v: Date.now() };
  }
  const p = RulePolicySchema.safeParse(parsed);
  if (!p.success) return { error: "invalid", v: Date.now() };
  const version = await activate(p.data, note, me.id, "RULES_UPDATED");
  refresh();
  return { saved: version, v: Date.now() };
}

/** 옛 버전으로 되돌리기: 그 값을 새 버전으로 저장 (이력은 지우지 않는다). version 0 = 코드 기본값 */
export async function revertRules(formData: FormData) {
  const me = await admin();
  if (!me) return;
  const to = Number(formData.get("version"));
  if (!Number.isInteger(to) || to < 0) return;
  const { DEFAULT_POLICY } = await import("@/lib/domain/rulePolicy");
  const row = to === 0 ? null : await db.rulePolicy.findUnique({ where: { version: to } });
  if (to !== 0 && !row) return;
  await activate(row ? parsePolicy(row.params) : DEFAULT_POLICY, `revert to v${to}`, me.id, "RULES_REVERTED");
  refresh();
}
