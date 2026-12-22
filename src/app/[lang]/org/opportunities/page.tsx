import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireOrg } from "@/lib/auth/org";
import { listOrgOpportunities, oppKindOf } from "@/lib/org-opportunities";
import { setOpportunityStatus } from "@/app/actions/opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, fill } from "@/lib/format";
import { OPP_SLUG } from "@/lib/domain/catalog";
import { Alert } from "@/components/form";
import { PlanNotice } from "@/components/PlanNotice";
import { limitsOf } from "@/lib/domain/billing";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { PublishDraftsButton } from "@/components/ImportForms";
import { viewsOf } from "@/lib/traffic";
import { DeadlinePill } from "@/components/DeadlinePill";
import { isPast } from "@/lib/domain/deadline";
import { Pill, statusTone } from "@/components/Pill";
import { Card, Icon, btn } from "@/components/ui";
import { db } from "@/lib/db";
import type { Flag } from "@/lib/domain/moderation";

export default async function OrgOpportunitiesPage({ params }: PageProps<"/[lang]/org/opportunities">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <OrgOpportunities lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

function StatusButton({ id, status, label, primary }: { id: string; status: string; label: string; primary?: boolean }) {
  return (
    <form action={setOpportunityStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className={`${btn.base} ${primary ? btn.primary : btn.secondary} h-8 px-3 text-xs`}>{label}</button>
    </form>
  );
}

async function OrgOpportunities({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { org } = await requireOrg(lang);
  const t = dict.orgOpp;
  const kind = oppKindOf(org.type);
  if (!kind) return <EmptyState>{t.unsupported}</EmptyState>;

  const rows = await listOrgOpportunities(org.id, kind);
  // 심사 중(REVIEW)·운영자 삭제(REMOVED) 글은 사유를 보여 준다 (AD-02)
  const held = rows.filter((r) => r.status === "REVIEW" || r.status === "REMOVED").map((r) => r.id);
  const reviews = new Map(held.length ? (await db.moderationReview.findMany({ where: { oppType: kind, oppId: { in: held } } })).map((m) => [m.oppId, m]) : []);
  const verified = org.verifyStatus === "VERIFIED";
  const views = await viewsOf(
    kind,
    rows.map((r) => r.id),
  );
  const drafts = rows.filter((r) => r.status === "DRAFT").length;
  const limit = limitsOf(org).openOpportunities;
  const openCount = rows.filter((r) => r.status === "OPEN").length;
  const full = openCount >= limit;

  return (
    <>
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        actions={
          <>
            <Link href={`/${lang}/org/opportunities/import`} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
              {dict.oppImport.title}
            </Link>
            <Link href={`/${lang}/org/opportunities/new`} className={`${btn.base} ${btn.primary} ${btn.md}`}>
              <span className="text-lg leading-none">+</span> {t.new}
            </Link>
          </>
        }
      />
      {!verified && (
        <div className="mb-5">
          <Alert tone="info">{t.notVerified}</Alert>
        </div>
      )}
      {verified && (
        <div className="mb-5">
          {full ? (
            <PlanNotice lang={lang} dict={dict} text={fill(dict.billing.openLimitReached, { n: openCount, limit })} />
          ) : (
            <p className="text-xs text-slate-500">{fill(dict.billing.openUsage, { n: openCount, limit })}</p>
          )}
        </div>
      )}
      {verified && <PublishDraftsButton n={drafts > 1 ? drafts : 0} dict={dict} />}
      {rows.length === 0 ? (
        <EmptyState>{t.empty}</EmptyState>
      ) : (
        <Card className="divide-y overflow-hidden">
          {rows.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={statusTone(r.status)}>{dict.enums.oppStatus[r.status as keyof typeof dict.enums.oppStatus] ?? r.status}</Pill>
                  <span className="text-xs text-slate-400">{date(r.createdAt, lang)}</span>
                  <DeadlinePill closesAt={r.closesAt} dict={dict} lang={lang} />
                </div>
                {r.status === "OPEN" ? (
                  <Link href={`/${lang}/opportunities/${OPP_SLUG[kind]}/${r.id}`} className="mt-1.5 block truncate font-semibold hover:text-brand-700">
                    {r.title}
                  </Link>
                ) : (
                  <p className="mt-1.5 truncate font-semibold">{r.title}</p>
                )}
                {reviews.has(r.id) && <HeldNote review={reviews.get(r.id)!} removed={r.status === "REMOVED"} lang={lang} dict={dict} />}
              </div>
              <Link href={`/${lang}/org/applications?opp=${r.id}`} className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-50">
                <Icon name="users" className="size-4" />
                {t.applicants} <strong className="text-slate-900">{r.applicants}</strong>
              </Link>
              <span className="text-sm text-slate-600" title={dict.traffic.viewsHint}>
                {dict.traffic.views} <strong className="text-slate-900 tabular-nums">{views.get(r.id) ?? 0}</strong>
              </span>
              <div className="flex flex-wrap gap-2">
                <Link href={`/${lang}/org/opportunities/${r.id}/matches`} className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>
                  <Icon name="sparkles" className="size-3.5 text-violet-600" />
                  {dict.match.orgFind}
                </Link>
                {r.status !== "REMOVED" && (
                  <Link href={`/${lang}/org/opportunities/${r.id}/edit`} className={`${btn.base} ${btn.ghost} h-8 px-3 text-xs`}>
                    {t.edit}
                  </Link>
                )}
                {r.status === "REVIEW" && verified && <StatusButton id={r.id} status="OPEN" label={t.resubmit} primary />}
                {r.status === "REVIEW" && <StatusButton id={r.id} status="DRAFT" label={t.toDraft} />}
                {r.status === "DRAFT" && verified && !full && <StatusButton id={r.id} status="OPEN" label={t.publish} primary />}
                {r.status === "OPEN" && <StatusButton id={r.id} status="CLOSED" label={t.close} />}
                {r.status === "CLOSED" && isPast(r.closesAt) && <span className="self-center text-xs text-amber-700">{dict.deadline.reopenHint}</span>}
                {r.status === "CLOSED" && verified && !full && !isPast(r.closesAt) && <StatusButton id={r.id} status="OPEN" label={t.reopen} />}
                {r.status === "CLOSED" && <StatusButton id={r.id} status="DRAFT" label={t.toDraft} />}
              </div>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

function HeldNote({ review, removed, lang, dict }: { review: { flags: unknown; note: string | null }; removed: boolean; lang: Locale; dict: Dictionary }) {
  const flags = (review.flags as Flag[]) ?? [];
  const kinds = dict.moderation.kinds as Record<string, string>;
  return (
    <div className={`mt-2 rounded-lg px-3 py-2 text-xs ${removed ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
      <p className="font-medium">{removed ? dict.orgOpp.removedNote : dict.orgOpp.reviewNote}</p>
      {flags.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {flags.map((f, i) => (
            <li key={i}>
              {kinds[f.kind] ?? f.kind}
              {(f[lang] || f.quote) && <span className="text-slate-600"> — {f[lang] || `“${f.quote}”`}</span>}
            </li>
          ))}
        </ul>
      )}
      {review.note && (
        <p className="mt-1">
          {dict.moderation.adminNote}: {review.note}
        </p>
      )}
    </div>
  );
}
