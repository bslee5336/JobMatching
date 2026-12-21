import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { invoiceFees, settleInvoice, waiveFee } from "@/app/actions/billing";
import { effectivePlan, type Plan } from "@/lib/domain/billing";
import { orgName } from "@/lib/opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, dateTime, money } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card, btn } from "@/components/ui";

// AD-07 정산: 입금 확인 대기 청구서, 미청구 수수료, 유료 기관
export default async function AdminBillingPage({ params, searchParams }: PageProps<"/[lang]/admin/billing">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.billingAdmin.title} subtitle={dict.billingAdmin.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <AdminBilling lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const TABS = ["ISSUED", "PAID", "VOID"] as const;
const orgSel = { select: { id: true, nameKo: true, nameVi: true, nameEn: true, type: true, country: true } } as const;

function Act({ action, fields, label, danger }: { action: (fd: FormData) => Promise<void>; fields: Record<string, string>; label: string; danger?: boolean }) {
  return (
    <form action={action}>
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button className={`${btn.base} h-8 px-3 text-xs ${danger ? "border border-red-200 bg-white text-red-600 hover:bg-red-50" : btn.primary}`}>{label}</button>
    </form>
  );
}

async function AdminBilling({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(lang);
  const t = dict.billingAdmin;
  const b = dict.billing;
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(String(sp.status)) ? (sp.status as (typeof TABS)[number]) : "ISSUED";

  const [invoices, fees, paidOrgs, counts] = await Promise.all([
    db.invoice.findMany({ where: { status: tab }, orderBy: tab === "ISSUED" ? [{ reportedAt: { sort: "desc", nulls: "last" } }, { createdAt: "asc" }] : { updatedAt: "desc" }, take: 100, include: { org: orgSel } }),
    db.feeCharge.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, include: { org: orgSel } }),
    db.organization.findMany({ where: { plan: { not: "FREE" }, planUntil: { gt: new Date() } }, orderBy: { planUntil: "asc" }, select: { id: true, nameKo: true, nameVi: true, nameEn: true, plan: true, planUntil: true } }),
    db.invoice.groupBy({ by: ["status"], _count: true }),
  ]);
  const count = Object.fromEntries(counts.map((c) => [c.status, c._count]));

  // 미청구 수수료: 기관 × 통화로 묶는다
  const groups = new Map<string, { org: (typeof fees)[number]["org"]; currency: string; items: typeof fees }>();
  for (const f of fees) {
    const key = `${f.orgId}:${f.currency}`;
    const g = groups.get(key) ?? { org: f.org, currency: f.currency, items: [] };
    g.items.push(f);
    groups.set(key, g);
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex flex-wrap gap-2 text-sm">
          {TABS.map((k) => (
            <Link key={k} href={`/${lang}/admin/billing?status=${k}`} className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 font-medium ${tab === k ? "bg-slate-900 text-white" : "border bg-white text-slate-600 hover:bg-slate-50"}`}>
              {b.status[k]}
              <span className={`rounded-full px-1.5 text-xs ${tab === k ? "bg-white/20" : "bg-slate-100"}`}>{count[k] ?? 0}</span>
            </Link>
          ))}
        </div>
        {invoices.length === 0 ? (
          <EmptyState>{t.noInvoices}</EmptyState>
        ) : (
          <Card className="divide-y">
            {invoices.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <div className="min-w-0 space-y-0.5">
                  <p>
                    <span className="font-mono font-semibold">{i.number}</span> · {orgName(i.org, lang)} <span className="text-xs text-slate-500">({dict.roles[i.org.type].label})</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {i.kind === "SUBSCRIPTION" ? `${b.plans[(i.plan ?? "BASIC") as Plan].name} · ${i.months}${t.monthsShort}` : b.feeInvoice} · {b.issued} {date(i.createdAt, lang)} · {b.due} {date(i.dueAt, lang)}
                  </p>
                  {i.payerNote && (
                    <p className="text-xs text-violet-700">
                      {t.payerNote}: {i.payerNote}
                      {i.reportedAt ? ` · ${dateTime(i.reportedAt, lang)}` : ""}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums">{money(i.amount, i.currency, lang)}</span>
                  {i.status === "ISSUED" ? (
                    <>
                      <Act action={settleInvoice} fields={{ id: i.id, to: "PAID" }} label={t.confirmPaid} />
                      <Act action={settleInvoice} fields={{ id: i.id, to: "VOID" }} label={t.void} danger />
                    </>
                  ) : (
                    <Pill tone={i.status === "PAID" ? "emerald" : "slate"}>{b.status[i.status as keyof typeof b.status]}</Pill>
                  )}
                </div>
              </div>
            ))}
          </Card>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{t.pendingFees}</h2>
        {groups.size === 0 ? (
          <EmptyState>{t.noFees}</EmptyState>
        ) : (
          [...groups.values()].map((g) => (
            <Card key={`${g.org.id}:${g.currency}`} className="space-y-3 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">
                  {orgName(g.org, lang)} <span className="text-xs font-normal text-slate-500">({dict.roles[g.org.type].label})</span>
                </p>
                <div className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums">{money(g.items.reduce((s, f) => s + f.amount, 0), g.currency, lang)}</span>
                  <Act action={invoiceFees} fields={{ orgId: g.org.id, currency: g.currency }} label={t.issueFeeInvoice} />
                </div>
              </div>
              <ul className="divide-y rounded-xl border">
                {g.items.map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="min-w-0 truncate">
                      {b.feeKind[f.kind as keyof typeof b.feeKind]} · {(f.basis as { title?: string }).title ?? ""} <span className="text-xs text-slate-400">· {date(f.createdAt, lang)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums">{money(f.amount, f.currency, lang)}</span>
                      <form action={waiveFee}>
                        <input type="hidden" name="id" value={f.id} />
                        <button className="text-xs text-slate-500 hover:underline">{t.waive}</button>
                      </form>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{t.paidOrgs}</h2>
        {paidOrgs.length === 0 ? (
          <EmptyState>{t.noPaidOrgs}</EmptyState>
        ) : (
          <Card className="divide-y text-sm">
            {paidOrgs.map((o) => (
              <div key={o.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span>{orgName(o, lang)}</span>
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  <Pill tone="brand">{b.plans[effectivePlan(o)].name}</Pill>~ {o.planUntil ? date(o.planUntil, lang) : ""}
                </span>
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}
