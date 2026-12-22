import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { handleFeedback } from "@/app/actions/feedback";
import { isOneOf } from "@/lib/domain/catalog";
import { FEEDBACK_STATUSES } from "@/lib/domain/feedback";
import { isLocale, localeLabels, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { textareaCls } from "@/components/form";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card, btn } from "@/components/ui";

export default async function AdminFeedbackPage({ params, searchParams }: PageProps<"/[lang]/admin/feedback">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.feedback.adminTitle} subtitle={dict.feedback.adminSubtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <List lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(lang);
  const sp = await searchParams;
  const status = isOneOf(FEEDBACK_STATUSES, sp.status) ? sp.status : "NEW";
  const t = dict.feedback;
  const [rows, counts] = await Promise.all([
    db.feedback.findMany({ where: { status }, orderBy: { createdAt: "desc" }, take: 100, include: { user: { select: { name: true } } } }),
    db.feedback.groupBy({ by: ["status"], _count: true }),
  ]);
  const roles = dict.roles as Record<string, { label: string }>;
  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap gap-2 text-sm">
        {FEEDBACK_STATUSES.map((s) => (
          <Link key={s} href={`/${lang}/admin/feedback?status=${s}`} aria-current={s === status ? "true" : undefined} className={`rounded-full px-4 py-1.5 ${s === status ? "bg-slate-900 text-white" : "border bg-white text-slate-600"}`}>
            {t.status[s]} {counts.find((c) => c.status === s)?._count ?? 0}
          </Link>
        ))}
      </nav>
      {rows.length === 0 && <EmptyState>{t.empty}</EmptyState>}
      {rows.map((r) => (
        <Card key={r.id} className="space-y-3 p-5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex flex-wrap gap-1.5">
              <Pill tone="brand">{t.kinds[r.kind as keyof typeof t.kinds]}</Pill>
              <Pill>{roles[r.role]?.label ?? (r.role === "GUEST" ? t.guest : r.role)}</Pill>
              <Pill>{localeLabels[r.locale]}</Pill>
            </span>
            <span className="text-xs text-slate-500">{dateTime(r.createdAt, lang)}</span>
          </div>
          <p className="leading-relaxed break-words whitespace-pre-line text-slate-800">{r.message}</p>
          <p className="text-xs break-all text-slate-500">
            {r.user?.name}
            {r.email && (
              <a href={`mailto:${r.email}`} className="text-brand-700 hover:underline">
                {r.email}
              </a>
            )}
            {r.path && `${r.user || r.email ? " · " : ""}${t.page} ${r.path}`}
          </p>
          <form action={handleFeedback} className="space-y-2 border-t pt-3">
            <input type="hidden" name="id" value={r.id} />
            {r.userId && <textarea name="reply" defaultValue={r.reply ?? ""} maxLength={1000} rows={2} placeholder={t.replyPh} aria-label={t.reply} className={textareaCls} />}
            <div className="flex flex-wrap gap-2">
              <select name="status" defaultValue={r.status === "NEW" ? "DONE" : r.status} aria-label={t.change} className="h-9 rounded-lg border bg-white px-2">
                {FEEDBACK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t.status[s]}
                  </option>
                ))}
              </select>
              <button className={`${btn.base} ${btn.secondary} h-9 px-3 text-xs`}>{dict.form.save}</button>
            </div>
          </form>
        </Card>
      ))}
    </div>
  );
}
