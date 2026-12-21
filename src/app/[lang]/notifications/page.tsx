import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/guards";
import { markAllRead, openNotification, setEmailNotify } from "@/app/actions/notifications";
import { notificationText, type NotifyParams } from "@/lib/notify/text";
import { mailConfigured } from "@/lib/notify/mail";
import { pushConfigured, vapidPublicKey } from "@/lib/notify/push";
import { PushToggle } from "@/components/PushToggle";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Card, Icon, btn } from "@/components/ui";

export default async function NotificationsPage({ params }: PageProps<"/[lang]/notifications">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.notif.title} subtitle={dict.notif.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Notifications lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Notifications({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await requireUser(lang);
  const t = dict.notif;
  const [rows, me] = await Promise.all([
    db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.user.findUniqueOrThrow({ where: { id: user.id }, select: { emailNotify: true } }),
  ]);
  const unread = rows.filter((n) => !n.readAt).length;

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <div className="flex items-center gap-2 text-slate-600">
          <Icon name="mail" className="size-4" />
          <span>{me.emailNotify ? t.emailOn : t.emailOff}</span>
          {!mailConfigured() && <span className="text-xs text-slate-400">· {t.emailNotConfigured}</span>}
        </div>
        <div className="flex gap-2">
          <form action={setEmailNotify}>
            <input type="hidden" name="on" value={me.emailNotify ? "0" : "1"} />
            <button className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>{me.emailNotify ? t.turnOff : t.turnOn}</button>
          </form>
          {unread > 0 && (
            <form action={markAllRead}>
              <button className={`${btn.base} ${btn.ghost} h-8 px-3 text-xs`}>{t.markAll}</button>
            </form>
          )}
        </div>
      </Card>

      {pushConfigured() && (
        <Card className="space-y-1 p-4 text-sm">
          <PushToggle publicKey={vapidPublicKey()} dict={dict} />
          <p className="text-xs text-slate-500">{dict.push.help}</p>
        </Card>
      )}

      {rows.length === 0 ? (
        <EmptyState>{t.empty}</EmptyState>
      ) : (
        <Card className="divide-y">
          {rows.map((n) => (
            <form key={n.id} action={openNotification}>
              <input type="hidden" name="id" value={n.id} />
              <input type="hidden" name="lang" value={lang} />
              <button className={`flex w-full items-start gap-3 px-4 py-3 text-left text-sm hover:bg-slate-50 ${n.readAt ? "text-slate-500" : "text-slate-900"}`}>
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-brand-600"}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className={`block ${n.readAt ? "" : "font-medium"}`}>{notificationText(dict, lang, n.kind, n.params as NotifyParams)}</span>
                  <span className="text-xs text-slate-400">{dateTime(n.createdAt, lang)}</span>
                </span>
                <Icon name="arrow" className="mt-0.5 size-4 shrink-0 text-slate-300" />
              </button>
            </form>
          ))}
        </Card>
      )}
    </div>
  );
}
