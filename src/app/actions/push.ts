"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";

const subSchema = z.object({
  endpoint: z.string().url().max(1000).refine((u) => u.startsWith("https://")),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

/** 이 기기에서 푸시 알림 받기 */
export async function savePushSubscription(sub: unknown, userAgent: string) {
  const user = await getCurrentUser();
  if (!user) return { ok: false };
  const p = subSchema.safeParse(sub);
  if (!p.success) return { ok: false };
  const { endpoint, keys } = p.data;
  await db.pushSubscription.upsert({
    where: { endpoint },
    create: { userId: user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth, userAgent: userAgent.slice(0, 200) },
    update: { userId: user.id, p256dh: keys.p256dh, auth: keys.auth, userAgent: userAgent.slice(0, 200) },
  });
  // 한 사람당 기기 10대까지 (오래된 것부터 지움)
  const subs = await db.pushSubscription.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { id: true } });
  if (subs.length > 10) await db.pushSubscription.deleteMany({ where: { id: { in: subs.slice(10).map((s) => s.id) } } });
  return { ok: true };
}

/** 이 기기의 푸시 끄기 */
export async function deletePushSubscription(endpoint: string) {
  const user = await getCurrentUser();
  if (!user) return { ok: false };
  await db.pushSubscription.deleteMany({ where: { endpoint, userId: user.id } });
  return { ok: true };
}
