"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { getMyOrg } from "@/lib/auth/org";
import { getCurrentUser } from "@/lib/auth/session";
import { adminIds } from "@/lib/billing";
import { isOneOf } from "@/lib/domain/catalog";
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, safePath } from "@/lib/domain/feedback";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { notify } from "@/lib/notify";
import { allow, clientIp } from "@/lib/ratelimit";

export type FeedbackState = { ok?: boolean; error?: "invalid" | "rate" } | undefined;

const Input = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  message: z.string().trim().min(5).max(3000),
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email().max(200)]).default(""),
  from: z.string().default(""),
  lang: z.string().default(""),
});

export async function sendFeedback(_prev: FeedbackState, fd: FormData): Promise<FeedbackState> {
  if (String(fd.get("website") ?? "") !== "") return { ok: true }; // 자동 프로그램
  const p = Input.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "invalid" };
  const me = await getCurrentUser();
  const who = me ? `u:${me.id}` : `ip:${clientIp(await headers())}`;
  if (!(await allow(`feedback:${who}`, me ? 20 : 5, 3600)) || (!me && !(await allow("feedback:guests", 200, 86400)))) return { error: "rate" };
  const role = !me ? "GUEST" : me.role === "ORG_MEMBER" ? ((await getMyOrg(me.id))?.type ?? "ORG_MEMBER") : me.role;
  const d = p.data;
  await db.feedback.create({
    data: { userId: me?.id, role, kind: d.kind, message: d.message, path: safePath(d.from), email: me ? null : d.email || null, locale: isLocale(d.lang) ? d.lang : defaultLocale },
  });
  await notify(await adminIds(), "FEEDBACK_NEW", { title: d.message.slice(0, 60) }, "/admin/feedback");
  return { ok: true };
}

/** 운영자: 상태를 바꾸고, 답을 쓰면 로그인한 회원에게 알린다 */
export async function handleFeedback(fd: FormData) {
  const me = await getCurrentUser();
  const status = fd.get("status");
  if (me?.role !== "ADMIN" || !isOneOf(FEEDBACK_STATUSES, status)) return;
  const row = await db.feedback.findUnique({ where: { id: String(fd.get("id") ?? "") } });
  if (!row) return;
  const reply = String(fd.get("reply") ?? "").trim().slice(0, 1000) || null;
  const news = !!row.userId && !!reply && reply !== row.reply;
  await db.feedback.update({ where: { id: row.id }, data: { status, ...(row.userId ? { reply, repliedAt: news ? new Date() : row.repliedAt } : {}) } });
  await db.auditLog.create({ data: { actorId: me.id, action: `FEEDBACK_${status}`, target: `Feedback:${row.id}`, meta: { replied: news } } });
  if (news) await notify([row.userId!], "FEEDBACK_REPLY", {}, "/feedback");
  refresh();
}
