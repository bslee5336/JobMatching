import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { decideModeration } from "@/app/actions/reports";
import { loadOppRow } from "@/lib/moderation";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { OPP_SLUG, type OppTypeCode } from "@/lib/domain/catalog";
import type { Flag } from "@/lib/domain/moderation";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card, btn, inputCls } from "@/components/ui";

// AD-02 공고·과정 심사 큐: 규칙·AI가 표시한 글. 보류(REVIEW) 글이 먼저. 승인하면 공개, 내리면 REMOVED
export default async function AdminModerationPage({ params }: PageProps<"/[lang]/admin/moderation">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.moderation.title} subtitle={dict.moderation.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Queue lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

const RISK_TONE = { HIGH: "red", MEDIUM: "amber", LOW: "slate" } as const;

async function Queue({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await requireAdmin(lang);
  const t = dict.moderation;
  const [open, recent] = await Promise.all([
    db.moderationReview.findMany({ where: { status: "OPEN" }, orderBy: { updatedAt: "asc" }, take: 100 }),
    db.moderationReview.findMany({ where: { status: { in: ["APPROVED", "REMOVED"] } }, orderBy: { reviewedAt: "desc" }, take: 20 }),
  ]);
  const rows = await Promise.all(open.map(async (m) => ({ m, opp: await loadOppRow(m.oppType as OppTypeCode, m.oppId) })));
  rows.sort((a, b) => Number(b.opp?.status === "REVIEW") - Number(a.opp?.status === "REVIEW"));
  const orgs = new Map((await db.organization.findMany({ where: { id: { in: [...open, ...recent].map((m) => m.orgId) } }, select: { id: true, nameKo: true } })).map((o) => [o.id, o.nameKo]));
  const kinds = t.kinds as Record<string, string>;

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
          {t.queue} ({rows.length})
        </h2>
        {rows.length === 0 && <EmptyState>{t.empty}</EmptyState>}
        {rows.map(({ m, opp }) => (
          <Card key={m.id} className="space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={RISK_TONE[m.risk as keyof typeof RISK_TONE] ?? "slate"}>{t.risk[m.risk as keyof typeof t.risk] ?? m.risk}</Pill>
              {opp && <Pill tone={opp.status === "REVIEW" ? "amber" : "emerald"}>{dict.enums.oppStatus[opp.status as keyof typeof dict.enums.oppStatus] ?? opp.status}</Pill>}
              <span className="text-xs text-slate-500">{dict.enums.oppType[m.oppType as keyof typeof dict.enums.oppType]}</span>
              <span className="text-xs text-slate-400">· {orgs.get(m.orgId)} · {dateTime(m.updatedAt, lang)}</span>
              {!m.aiChecked && <span className="text-xs text-slate-400">· {t.aiPending}</span>}
            </div>
            <p className="font-semibold">{opp?.title ?? "—"}</p>
            {opp && <p className="line-clamp-4 text-sm whitespace-pre-wrap text-slate-600">{opp.description}</p>}
            <ul className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
              {((m.flags as Flag[]) ?? []).map((f, i) => (
                <li key={i}>
                  <span className="font-medium">{kinds[f.kind] ?? f.kind}</span>
                  <span className="text-xs text-slate-400"> ({f.source})</span>
                  {f.quote && <span className="text-slate-600"> — “{f.quote}”</span>}
                  {f[lang] && <span className="block text-xs text-slate-500">{f[lang]}</span>}
                </li>
              ))}
            </ul>
            <form action={decideModeration} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={m.id} />
              <input name="note" maxLength={1000} placeholder={t.notePlaceholder} className={`${inputCls} h-9 min-w-56 flex-1`} />
              <button name="decision" value="APPROVE" className={`${btn.base} ${btn.primary} h-9 px-3 text-sm`}>
                {t.approve}
              </button>
              <button name="decision" value="REMOVE" className={`${btn.base} ${btn.danger} h-9 px-3 text-sm`}>
                {t.remove}
              </button>
            </form>
          </Card>
        ))}
      </section>

      {recent.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{t.recent}</h2>
          <Card className="divide-y text-sm">
            {recent.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                <Pill tone={m.status === "APPROVED" ? "emerald" : "red"}>{t.decided[m.status as keyof typeof t.decided]}</Pill>
                {m.status === "APPROVED" ? (
                  <Link href={`/${lang}/opportunities/${OPP_SLUG[m.oppType as OppTypeCode]}/${m.oppId}`} className="hover:underline">
                    {orgs.get(m.orgId)}
                  </Link>
                ) : (
                  <span>{orgs.get(m.orgId)}</span>
                )}
                {m.note && <span className="text-xs text-slate-500">— {m.note}</span>}
                <span className="ml-auto text-xs text-slate-400">{m.reviewedAt ? dateTime(m.reviewedAt, lang) : ""}</span>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}
