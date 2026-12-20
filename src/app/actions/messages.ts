"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { aiConfigured } from "@/lib/ai/claude";
import { translateText } from "@/lib/ai/translate";
import { hasAiConsent } from "@/lib/matching/engine";
import { isThreadKind, loadThread, threadWhere } from "@/lib/messages";
import { notify, orgMemberIds } from "@/lib/notify";
import { isLocale } from "@/lib/i18n/config";

export type SendState = { error?: string; done?: number } | undefined;

/** 메시지 보내기 (스레드 참여자만, 열린 스레드만) */
export async function sendMessage(_prev: SendState, formData: FormData): Promise<SendState> {
  const user = await getCurrentUser();
  if (!user) return { error: "forbidden" };
  const kind = String(formData.get("kind") ?? "");
  const id = String(formData.get("id") ?? "");
  const body = String(formData.get("body") ?? "").trim().slice(0, 4000);
  if (!isThreadKind(kind) || !body) return { error: "invalid" };
  const t = await loadThread(kind, id, user);
  if (!t) return { error: "forbidden" };
  if (!t.open) return { error: "closed" };
  await db.message.create({ data: { ...threadWhere(kind, id), senderId: user.id, body } });
  const to = t.side === "CANDIDATE" ? await orgMemberIds(t.org.id) : [t.candidateUserId];
  await notify(to.filter((u) => u !== user.id), "MESSAGE_NEW", { title: t.title }, `/messages/${kind}/${id}`);
  refresh();
  return { done: Date.now() };
}

/**
 * 메시지를 읽는 사람의 언어로 번역한다 (원문은 그대로, 번역은 캐시).
 * 후보자가 쓴 메시지는 그 후보자가 AI 처리에 동의했을 때만 AI로 보낸다.
 */
export async function translateMessage(formData: FormData) {
  const user = await getCurrentUser();
  if (!user || !aiConfigured()) return;
  const messageId = String(formData.get("messageId") ?? "");
  const lang = String(formData.get("lang") ?? "");
  if (!isLocale(lang)) return;
  const m = await db.message.findUnique({ where: { id: messageId }, include: { sender: { select: { id: true, role: true } } } });
  if (!m) return;
  const kind = m.applicationId ? "app" : "eng";
  const t = await loadThread(kind, (m.applicationId ?? m.engagementId)!, user);
  if (!t) return;
  const cached = (m.translations ?? {}) as Record<string, string>;
  if (cached[lang]) return;
  if (m.sender.role === "CANDIDATE" && !(await hasAiConsent(m.sender.id))) return;
  const out = await translateText(m.body, lang, m.id);
  if (!out) return;
  await db.message.update({ where: { id: m.id }, data: { translations: { ...cached, [lang]: out } } });
  refresh();
}
