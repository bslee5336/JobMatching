import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Card, btn, inputCls } from "@/components/ui";

const PAGE = 50;
type SP = Record<string, string | string[] | undefined>;

// 처리 기록 (감사 로그) — 읽기 전용. 고치거나 지우는 기능은 두지 않는다
export default async function AuditPage({ params, searchParams }: PageProps<"/[lang]/admin/audit">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.audit.title} subtitle={dict.audit.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Audit lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Audit({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<SP> }) {
  await requireAdmin(lang);
  const sp = await searchParams;
  const t = dict.audit;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim().slice(0, 100) : "");
  const [action, q, user] = [one("action"), one("q"), one("user")];
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  const c = { contains: q, mode: "insensitive" as const };
  const where = {
    AND: [
      ...(action ? [{ action: { contains: action, mode: "insensitive" as const } }] : []),
      ...(q ? [{ OR: [{ actor: { name: c } }, { actor: { email: c } }, { target: c }] }] : []),
      // 한 회원이 한 일과 그 회원에게 한 일
      ...(user ? [{ OR: [{ actorId: user }, { target: { in: [`User:${user}`, `USER:${user}`] } }] }] : []),
    ],
  };
  const rows = await db.auditLog.findMany({ where, orderBy: { at: "desc" }, skip: (page - 1) * PAGE, take: PAGE + 1, include: { actor: { select: { name: true, email: true, role: true } } } });
  const href = (p: number) => `/${lang}/admin/audit?${new URLSearchParams({ ...(action ? { action } : {}), ...(q ? { q } : {}), ...(user ? { user } : {}), page: String(p) })}`;
  return (
    <div className="space-y-5">
      <form className="grid gap-3 rounded-2xl border bg-white p-4 shadow-card sm:grid-cols-[1fr_1fr_auto]">
        {user && <input type="hidden" name="user" value={user} />}
        <input name="q" defaultValue={q} placeholder={t.search} aria-label={t.search} className={inputCls} />
        <input name="action" defaultValue={action} placeholder={t.actionPh} aria-label={t.actionPh} className={inputCls} />
        <button className={`${btn.base} ${btn.primary} h-11 px-5 text-sm`}>{dict.hiring.search}</button>
      </form>
      {user && (
        <Link href={`/${lang}/admin/audit`} className="text-sm text-brand-700 hover:underline">
          {t.clearUser}
        </Link>
      )}
      {rows.length === 0 ? (
        <EmptyState>{t.empty}</EmptyState>
      ) : (
        <Card>
          <ul className="divide-y text-sm">
            {rows.slice(0, PAGE).map((r) => (
              <li key={r.id} className="space-y-1 px-5 py-3">
                <p className="flex flex-wrap items-baseline gap-x-3">
                  <span className="text-xs text-slate-500">{dateTime(r.at, lang)}</span>
                  <span className="font-mono text-xs font-semibold text-slate-900">{r.action}</span>
                  <span>
                    {r.actor.name} <span className="text-xs break-all text-slate-500">{r.actor.email}</span>
                  </span>
                </p>
                <p className="font-mono text-xs break-all text-slate-500">
                  {r.target}
                  {r.meta ? ` ${JSON.stringify(r.meta).slice(0, 400)}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <nav className="flex justify-center gap-6 text-sm">
        {page > 1 && (
          <Link href={href(page - 1)} className="text-brand-700 hover:underline">
            {dict.hiring.prev}
          </Link>
        )}
        {rows.length > PAGE && (
          <Link href={href(page + 1)} className="text-brand-700 hover:underline">
            {dict.hiring.next}
          </Link>
        )}
      </nav>
    </div>
  );
}
