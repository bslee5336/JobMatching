import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth/org";
import { openOpportunityCount, workerCount } from "@/lib/billing";
import { cancelInvoice } from "@/app/actions/billing";
import { BILLING_PERIODS, LEAD_FEE, PAID_PLANS, PLACEMENT_RATE, PLAN_LIMITS, RECRUIT_RATE, billingCurrency, effectivePlan, planPrice, type Plan } from "@/lib/domain/billing";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, fill, money } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill, type Tone } from "@/components/Pill";
import { PaymentReportForm, PlanRequestForm } from "@/components/BillingForms";
import { Alert } from "@/components/form";
import { Card, Icon } from "@/components/ui";

// 기관 요금제·청구서 (수익 모델: 구독 + 수수료). 결제는 계좌이체 후 운영자 확인.
export default async function BillingPage({ params }: PageProps<"/[lang]/org/billing">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.billing.title} subtitle={dict.billing.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Billing lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

const invoiceTone = (s: string): Tone => (s === "PAID" ? "emerald" : s === "VOID" ? "slate" : "amber");

async function Billing({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { org } = await requireOrg(lang);
  const t = dict.billing;
  const plan = effectivePlan(org);
  const limits = PLAN_LIMITS[plan];
  const currency = billingCurrency(org.country);
  const isAgent = org.type === "LABOR_AGENT";
  const [used, invoices, pendingFees] = await Promise.all([
    isAgent ? workerCount(org.id) : openOpportunityCount(org.id),
    db.invoice.findMany({ where: { orgId: org.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.feeCharge.findMany({ where: { orgId: org.id, status: "PENDING" }, orderBy: { createdAt: "desc" } }),
  ]);
  const openSub = invoices.some((i) => i.kind === "SUBSCRIPTION" && i.status === "ISSUED");
  const bank = process.env.BILLING_BANK_INFO?.trim();
  const usageLimit = isAgent ? limits.workers : limits.openOpportunities;
  const periodLabel = (m: number) => (m === 12 ? t.yearly : t.monthly);

  return (
    <div className="space-y-6">
      {org.verifyStatus !== "VERIFIED" && <Alert tone="info">{t.notVerified}</Alert>}

      <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <p className="text-xs text-slate-500">{t.currentPlan}</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-bold">
            {t.plans[plan].name}
            {plan !== "FREE" && org.planUntil && <span className="text-sm font-normal text-slate-500">{fill(t.until, { date: date(org.planUntil, lang) })}</span>}
          </p>
          {org.plan !== "FREE" && plan === "FREE" && org.planUntil && <p className="mt-1 text-xs text-amber-700">{fill(t.expired, { date: date(org.planUntil, lang) })}</p>}
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500">{isAgent ? t.usageWorkers : t.usageOpen}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {used} <span className="text-base font-normal text-slate-400">/ {usageLimit}</span>
          </p>
        </div>
      </Card>

      <section className="grid gap-4 md:grid-cols-3">
        {(["FREE", ...PAID_PLANS] as Plan[]).map((p) => {
          const l = PLAN_LIMITS[p];
          const current = p === plan;
          return (
            <Card key={p} className={`flex flex-col gap-4 p-5 ${current ? "border-brand-300 ring-4 ring-brand-50" : ""}`}>
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold">{t.plans[p].name}</h2>
                  {current && <Pill tone="brand">{t.current}</Pill>}
                </div>
                <p className="mt-1 text-sm text-slate-600">{t.plans[p].desc}</p>
              </div>
              <p className="text-2xl font-bold tabular-nums">
                {p === "FREE" ? t.free : money(planPrice(p, 1, currency), currency, lang)}
                {p !== "FREE" && <span className="text-sm font-normal text-slate-500"> {t.perMonth}</span>}
              </p>
              <ul className="flex-1 space-y-1.5 text-sm text-slate-700">
                <li className="flex gap-2">
                  <Icon name="check" className="size-4 shrink-0 text-emerald-600" />
                  {isAgent ? fill(t.featWorkers, { n: l.workers }) : fill(t.featOpen, { n: l.openOpportunities })}
                </li>
                <li className={`flex gap-2 ${l.aiTools ? "" : "text-slate-400"}`}>
                  <Icon name={l.aiTools ? "check" : "x"} className={`size-4 shrink-0 ${l.aiTools ? "text-emerald-600" : ""}`} />
                  {t.featAi}
                </li>
                <li className={`flex gap-2 ${l.featured ? "" : "text-slate-400"}`}>
                  <Icon name={l.featured ? "check" : "x"} className={`size-4 shrink-0 ${l.featured ? "text-emerald-600" : ""}`} />
                  {t.featFeatured}
                </li>
              </ul>
              {p !== "FREE" && (
                <PlanRequestForm
                  plan={p}
                  dict={dict}
                  disabled={openSub || org.verifyStatus !== "VERIFIED"}
                  prices={BILLING_PERIODS.map((m) => ({ months: m, label: `${periodLabel(m)} · ${money(planPrice(p, m, currency), currency, lang)}` }))}
                />
              )}
            </Card>
          );
        })}
      </section>
      {openSub && <p className="text-xs text-slate-500">{t.openInvoiceNote}</p>}

      <Card className="space-y-3 p-6">
        <h2 className="font-semibold">{t.payTitle}</h2>
        {bank ? <p className="rounded-xl bg-slate-50 p-3 text-sm whitespace-pre-line text-slate-800">{bank}</p> : <p className="text-sm text-slate-500">{t.bankByAdmin}</p>}
        <p className="text-xs text-slate-500">{t.payHelp}</p>
      </Card>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{t.invoices}</h2>
        {invoices.length === 0 ? (
          <EmptyState>{t.noInvoices}</EmptyState>
        ) : (
          <Card className="divide-y">
            {invoices.map((i) => (
              <div key={i.id} className="space-y-2 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold">{i.number}</p>
                    <p className="text-xs text-slate-500">
                      {i.kind === "SUBSCRIPTION" ? `${t.plans[(i.plan ?? "BASIC") as Plan].name} · ${fill(t.months, { n: i.months ?? 1 })}` : t.feeInvoice} · {t.issued} {date(i.createdAt, lang)} · {t.due} {date(i.dueAt, lang)}
                    </p>
                  </div>
                  <span className="flex items-center gap-3">
                    <span className="font-semibold tabular-nums">{money(i.amount, i.currency, lang)}</span>
                    <Pill tone={invoiceTone(i.status)}>{t.status[i.status as keyof typeof t.status] ?? i.status}</Pill>
                  </span>
                </div>
                {i.status === "ISSUED" && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <PaymentReportForm id={i.id} current={i.payerNote} dict={dict} />
                    {i.kind === "SUBSCRIPTION" && (
                      <form action={cancelInvoice}>
                        <input type="hidden" name="id" value={i.id} />
                        <button className="text-xs text-red-600 hover:underline">{t.cancel}</button>
                      </form>
                    )}
                  </div>
                )}
                {i.status === "PAID" && i.paidAt && <p className="text-xs text-emerald-700">{fill(t.paidOn, { date: date(i.paidAt, lang) })}</p>}
              </div>
            ))}
          </Card>
        )}
      </section>

      {org.type !== "LABOR_AGENT" && (
        <Card className="space-y-3 p-6">
          <h2 className="font-semibold">{t.feesTitle}</h2>
          <p className="text-sm text-slate-600">
            {org.type === "COMPANY" && fill(t.feeRule.COMPANY, { pct: PLACEMENT_RATE * 100 })}
            {org.type === "UNIVERSITY" && fill(t.feeRule.UNIVERSITY, { pct: RECRUIT_RATE * 100 })}
            {org.type === "STUDY_AGENCY" && fill(t.feeRule.STUDY_AGENCY, { amount: money(LEAD_FEE[currency], currency, lang) })}
          </p>
          <p className="text-xs text-slate-500">{t.noCandidateFee}</p>
          {pendingFees.length > 0 && (
            <ul className="divide-y rounded-xl border text-sm">
              {pendingFees.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0 truncate">
                    {t.feeKind[f.kind as keyof typeof t.feeKind]} · {(f.basis as { title?: string }).title ?? ""}
                    <span className="text-xs text-slate-400"> · {date(f.createdAt, lang)}</span>
                  </span>
                  <span className="tabular-nums">{money(f.amount, f.currency, lang)}</span>
                </li>
              ))}
            </ul>
          )}
          {pendingFees.length > 0 && <p className="text-xs text-slate-500">{t.feesPendingNote}</p>}
        </Card>
      )}
    </div>
  );
}
