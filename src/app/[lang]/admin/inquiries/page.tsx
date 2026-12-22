import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { updateInquiry } from "@/app/actions/inquiry";
import { isOneOf } from "@/lib/domain/catalog";
import { isLocale, localeLabels, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card, btn } from "@/components/ui";

const STATUSES = ["NEW", "CONTACTED", "CLOSED"] as const;

export default async function InquiriesPage({ params, searchParams }: PageProps<"/[lang]/admin/inquiries">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.inquiries.title} subtitle={dict.inquiries.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Inquiries lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Inquiries({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(lang);
  const sp = await searchParams;
  const status = isOneOf(STATUSES, sp.status) ? sp.status : "NEW";
  const t = dict.inquiries;
  const [rows, counts] = await Promise.all([db.inquiry.findMany({ where: { status }, orderBy: { createdAt: "desc" }, take: 100 }), db.inquiry.groupBy({ by: ["status"], _count: true })]);
  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap gap-2 text-sm">
        {STATUSES.map((s) => (
          <Link key={s} href={`/${lang}/admin/inquiries?status=${s}`} aria-current={s === status ? "true" : undefined} className={`rounded-full px-4 py-1.5 ${s === status ? "bg-slate-900 text-white" : "border bg-white text-slate-600"}`}>
            {t.status[s]} {counts.find((c) => c.status === s)?._count ?? 0}
          </Link>
        ))}
      </nav>
      {rows.length === 0 && <EmptyState>{t.empty}</EmptyState>}
      {rows.map((r) => (
        <Card key={r.id} className="space-y-3 p-5 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-semibold">{r.orgName}</p>
              <p className="text-slate-600">
                {r.name} ·{" "}
                <a href={`mailto:${r.email}`} className="break-all text-brand-700 hover:underline">
                  {r.email}
                </a>
                {r.phone && ` · ${r.phone}`}
              </p>
            </div>
            <span className="flex gap-1.5">
              <Pill tone="brand">{dict.roles[r.orgType].label}</Pill>
              <Pill>{localeLabels[r.locale]}</Pill>
            </span>
          </div>
          <p className="leading-relaxed break-words whitespace-pre-line text-slate-800">{r.message}</p>
          <p className="text-xs text-slate-500">{dateTime(r.createdAt, lang)}</p>
          <form action={updateInquiry} className="flex flex-wrap items-center gap-2 border-t pt-3">
            <input type="hidden" name="id" value={r.id} />
            <input name="note" defaultValue={r.note ?? ""} maxLength={1000} placeholder={t.notePh} aria-label={t.notePh} className="h-9 min-w-48 flex-1 rounded-lg border px-3 text-sm" />
            <select name="status" defaultValue={r.status === "NEW" ? "CONTACTED" : r.status} aria-label={t.change} className="h-9 rounded-lg border bg-white px-2">
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t.status[s]}
                </option>
              ))}
            </select>
            <button className={`${btn.base} ${btn.secondary} h-9 px-3 text-xs`}>{dict.form.save}</button>
          </form>
        </Card>
      ))}
    </div>
  );
}
