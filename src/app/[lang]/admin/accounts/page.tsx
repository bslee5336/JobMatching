import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { dismissReset } from "@/app/actions/account";
import { mailConfigured } from "@/lib/notify/mail";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime, fill } from "@/lib/format";
import { IssueResetForm } from "@/components/AccountForms";
import { EmailDecisionForm } from "@/components/EmailForms";
import { Alert } from "@/components/form";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card } from "@/components/ui";

export default async function AdminAccountsPage({ params }: PageProps<"/[lang]/admin/accounts">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.account.adminTitle} subtitle={dict.account.adminSubtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Queue lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Queue({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await requireAdmin(lang);
  const t = dict.account;
  const rows = await db.passwordReset.findMany({
    where: { via: "ADMIN", usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { name: true, email: true, role: true, createdAt: true, candidate: { select: { phone: true } }, memberships: { select: { org: { select: { nameKo: true } } } } } } },
  });
  const changes = await db.emailChange.findMany({
    where: { via: "ADMIN", doneAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { name: true, email: true, candidate: { select: { phone: true } }, memberships: { select: { org: { select: { nameKo: true } } } } } } },
  });
  return (
    <div className="space-y-4">
      {changes.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">{dict.emailChange.adminTitle}</h2>
          {changes.map((c) => (
            <Card key={c.id} className="space-y-3 p-5 text-sm">
              <p className="break-all">
                <strong>{c.user.name}</strong>
                {c.user.memberships[0] && ` · ${c.user.memberships[0].org.nameKo}`} · {c.user.email} → <strong>{c.newEmail}</strong>
              </p>
              <p className="text-xs text-slate-500">
                {fill(t.requestedAt, { date: dateTime(c.createdAt, lang) })} · {t.phoneOnFile}: {c.user.candidate?.phone ?? "—"}
              </p>
              <EmailDecisionForm id={c.id} dict={dict} />
            </Card>
          ))}
          <h2 className="pt-4 font-semibold">{t.adminTitle}</h2>
        </section>
      )}
      {!mailConfigured() && <Alert tone="info">{t.adminNoMail}</Alert>}
      {rows.length === 0 ? (
        <EmptyState>{t.adminEmpty}</EmptyState>
      ) : (
        rows.map((r) => (
          <Card key={r.id} className="space-y-3 p-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                <strong>{r.user.name}</strong> · {r.user.email}
                {r.user.memberships[0] && ` · ${r.user.memberships[0].org.nameKo}`}
              </p>
              <Pill tone={r.tokenHash ? "emerald" : "amber"}>{r.tokenHash ? t.linkIssued : t.waiting}</Pill>
            </div>
            <p className="text-xs text-slate-500">
              {fill(t.requestedAt, { date: dateTime(r.createdAt, lang) })} · {t.phoneOnFile}: {r.user.candidate?.phone ?? "—"}
            </p>
            {/* 링크를 만든 뒤에도 폼을 그대로 두어 한 번 보이는 링크가 사라지지 않게 한다 */}
            <IssueResetForm id={r.id} issued={!!r.tokenHash} dict={dict} />
            <form action={dismissReset}>
              <input type="hidden" name="id" value={r.id} />
              <button className="text-xs text-red-600 hover:underline">{t.dismiss}</button>
            </form>
          </Card>
        ))
      )}
    </div>
  );
}
