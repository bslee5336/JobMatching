import "server-only";
import webpush from "web-push";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { isLocale } from "@/lib/i18n/config";
import { notificationText, type NotifyParams } from "./text";

// 웹 푸시 (PWA): VAPID 키가 있을 때만. 키는 운영 .env (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT)

export const pushConfigured = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY ?? "";

let ready = false;
function setup() {
  if (!ready) {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
    ready = true;
  }
}

/** 알림을 받는 사람의 모든 구독 기기로 보낸다. 만료된 구독(404·410)은 지운다. */
export async function pushNotifications(ids: string[]) {
  if (!pushConfigured() || ids.length === 0) return;
  setup();
  const rows = await db.notification.findMany({
    where: { id: { in: ids } },
    include: { user: { select: { locale: true, pushSubs: true } } },
  });
  for (const n of rows) {
    if (n.user.pushSubs.length === 0) continue;
    const lang = isLocale(n.user.locale) ? n.user.locale : "vi";
    const dict = await getDictionary(lang);
    // 잠금 화면에 보이므로 기관·제목 정도만 (메시지 본문·연락처는 넣지 않는다)
    const payload = JSON.stringify({ title: "K-Bridge VN", body: notificationText(dict, lang, n.kind, n.params as NotifyParams), url: `/${lang}${n.link}`, tag: n.kind });
    for (const s of n.user.pushSubs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400 });
        await db.pushSubscription.update({ where: { id: s.id }, data: { lastOkAt: new Date() } });
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
        else console.error("[push]", code ?? (e instanceof Error ? e.message : e));
      }
    }
  }
}
