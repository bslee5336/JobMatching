import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { isLocale } from "@/lib/i18n/config";
import { mailConfigured, sendMail } from "./mail";
import { notificationText, type NotifyKind, type NotifyParams } from "./text";
import { pushNotifications } from "./push";

// 알림 보내기: 인앱 알림을 저장하고, 응답 후(after) 이메일 수신을 켠 사람에게 메일을 보낸다.
// link는 언어 없는 경로("/my/applications") — 보여 줄 때 받는 사람 언어를 앞에 붙인다.

export async function notify(userIds: string[], kind: NotifyKind, params: NotifyParams, link: string) {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (ids.length === 0) return;
  const created = await db.notification.createManyAndReturn({
    data: ids.map((userId) => ({ userId, kind, params: params as object, link })),
    select: { id: true },
  });
  const notificationIds = created.map((n) => n.id);
  const deliver = async () => {
    await pushNotifications(notificationIds).catch((e) => console.error("[notify] push", e instanceof Error ? e.message : e));
    if (mailConfigured()) await emailNotifications(notificationIds).catch((e) => console.error("[notify] email", e instanceof Error ? e.message : e));
  };
  // 요청 중이면 응답 뒤에, 백그라운드 작업(자막·임베딩·오류 기록)에서는 바로 보낸다
  try {
    after(deliver);
  } catch {
    void deliver();
  }
}

/** 기관 구성원 전원 */
export async function orgMemberIds(orgId: string) {
  const ms = await db.orgMember.findMany({ where: { orgId }, select: { userId: true } });
  return ms.map((m) => m.userId);
}

function appUrl() {
  return (process.env.APP_URL ?? "").replace(/\/$/, "");
}

async function emailNotifications(ids: string[]) {
  const rows = await db.notification.findMany({
    where: { id: { in: ids }, emailedAt: null, user: { emailNotify: true } },
    include: { user: { select: { email: true, locale: true } } },
  });
  for (const n of rows) {
    const lang = isLocale(n.user.locale) ? n.user.locale : "vi";
    const dict = await getDictionary(lang);
    const text = notificationText(dict, lang, n.kind, n.params as NotifyParams);
    const url = `${appUrl()}/${lang}${n.link}`;
    const body = `${text}\n\n${url}\n\n—\n${dict.notif.emailFooter}\n${appUrl()}/${lang}/notifications`;
    try {
      await sendMail(n.user.email, `[K-Bridge VN] ${text}`, body);
      await db.notification.update({ where: { id: n.id }, data: { emailedAt: new Date() } });
    } catch (e) {
      console.error("[notify] send failed", n.id, e instanceof Error ? e.message : e);
    }
  }
}
