"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { notify } from "@/lib/notify";

// AI-10 사용자 만족도 (대화 단위 👍/👎) · AD-04 운영자 대화 검토 · AI-09 사람 이관 처리

export async function rateConversation(conversationId: string, rating: 1 | -1, note?: string) {
  const me = await getCurrentUser();
  if (!me || (rating !== 1 && rating !== -1)) return { ok: false };
  const r = await db.chatConversation.updateMany({ where: { id: conversationId, userId: me.id }, data: { rating, ratingNote: note?.trim().slice(0, 500) || null } });
  return { ok: r.count > 0 };
}

/** 검토 완료 (이관된 대화면 처리 완료 — 사용자에게 답을 알린다) */
export async function reviewConversation(formData: FormData) {
  const me = await getCurrentUser();
  if (me?.role !== "ADMIN") return;
  const id = String(formData.get("id") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 2000);
  const reply = formData.get("reply") === "on";
  const c = await db.chatConversation.findUnique({ where: { id }, select: { userId: true, escalated: true, reviewedAt: true } });
  if (!c) return;
  if (c.escalated && reply && note.length < 2) return;
  await db.chatConversation.update({ where: { id }, data: { reviewedAt: new Date(), reviewedById: me.id, reviewNote: note || null } });
  await db.auditLog.create({ data: { actorId: me.id, action: c.escalated ? "CHAT_RESOLVED" : "CHAT_REVIEWED", target: `ChatConversation:${id}`, meta: { replied: reply } } });
  if (c.escalated && reply) await notify([c.userId], "CHAT_RESOLVED", { note: note.slice(0, 300) }, "/chat");
  refresh();
}
