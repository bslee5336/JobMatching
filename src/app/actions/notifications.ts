"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { isLocale } from "@/lib/i18n/config";

/** 알림 하나를 읽음으로 표시하고 그 화면으로 이동 */
export async function openNotification(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) return;
  const id = String(formData.get("id") ?? "");
  const lang = String(formData.get("lang") ?? "");
  const n = await db.notification.findFirst({ where: { id, userId: user.id } });
  if (!n || !isLocale(lang)) return;
  if (!n.readAt) await db.notification.update({ where: { id }, data: { readAt: new Date() } });
  // 저장된 링크는 우리 사이트 경로만 ("/..."로 시작, "//" 금지)
  const safe = n.link.startsWith("/") && !n.link.startsWith("//") ? n.link : "/dashboard";
  redirect(`/${lang}${safe}`);
}

export async function markAllRead() {
  const user = await getCurrentUser();
  if (!user) return;
  await db.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
  refresh();
}

export async function setEmailNotify(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) return;
  await db.user.update({ where: { id: user.id }, data: { emailNotify: formData.get("on") === "1" } });
  refresh();
}
