import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { resetMemberTwoFactor } from "@/app/actions/twoFactor";
import { liftSanction, suspendMember } from "@/app/actions/reports";
import { isOneOf } from "@/lib/domain/catalog";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, dateTime, fill } from "@/lib/format";
import { Select, optionsOf } from "@/components/form";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card, btn, inputCls } from "@/components/ui";

const ROLES = ["CANDIDATE", "ORG_MEMBER", "ADMIN"] as const;
const STATUSES = ["ACTIVE", "SUSPENDED", "PENDING_CLAIM", "DELETED"] as const;
const PAGE = 30;
type SP = Record<string, string | string[] | undefined>;

export default async function AdminUsersPage({ params, searchParams }: PageProps<"/[lang]/admin/users">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.members.title} subtitle={dict.members.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Users lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Users({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<SP> }) {
  await requireAdmin(lang);
  const sp = await searchParams;
  const t = dict.members;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const role = isOneOf(ROLES, sp.role) ? sp.role : undefined;
  const status = isOneOf(STATUSES, sp.status) ? sp.status : undefined;
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const c = { contains: q, mode: "insensitive" as const };
  const where = {
    // 탈퇴한 계정은 따로 골랐을 때만 보여 준다
    status: status ?? { not: "DELETED" },
    ...(role ? { role } : {}),
    ...(q ? { OR: [{ name: c }, { email: c }, { memberships: { some: { org: { nameKo: c } } } }, { candidate: { phone: c } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: {
        id: true, name: true, email: true, role: true, status: true, totpEnabledAt: true, createdAt: true, deletedAt: true,
        memberships: { select: { role: true, org: { select: { nameKo: true } } } },
        candidate: { select: { completeness: true, _count: { select: { applications: true, engagements: true } } } },
        sessions: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    }),
    db.user.count({ where }),
  ]);
  const href = (p: number) => `/${lang}/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(role ? { role } : {}), ...(status ? { status } : {}), page: String(p) })}`;
  return (
    <div className="space-y-5">
      <form className="grid gap-3 rounded-2xl border bg-white p-4 shadow-card sm:grid-cols-[2fr_1fr_1fr_auto]">
        <input name="q" defaultValue={q} placeholder={t.search} aria-label={t.search} className={inputCls} />
        <Select name="role" defaultValue={role} placeholder={t.anyRole} options={optionsOf(ROLES, dict.dashboardExtra.roleLabel)} />
        <Select name="status" defaultValue={status} placeholder={t.anyStatus} options={optionsOf(STATUSES, t.status)} />
        <button className={`${btn.base} ${btn.primary} h-11 px-5 text-sm`}>{dict.hiring.search}</button>
      </form>
      <p className="text-sm text-slate-500">{fill(t.count, { n: total })}</p>
      {rows.length === 0 && <EmptyState>{t.empty}</EmptyState>}
      {rows.map((u) => (
        <Card key={u.id} className="space-y-3 p-5 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold">
                {u.name} <span className="font-normal break-all text-slate-500">{u.email}</span>
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {fill(t.joined, { date: date(u.createdAt, lang) })} · {u.sessions[0] ? fill(t.lastLogin, { date: dateTime(u.sessions[0].createdAt, lang) }) : t.noLogin}
              </p>
            </div>
            <span className="flex gap-1.5">
              {u.totpEnabledAt && <Pill tone="violet">{dict.twoFactor.title}</Pill>}
              <Pill tone="brand">{dict.dashboardExtra.roleLabel[u.role]}</Pill>
              <Pill tone={u.status === "ACTIVE" ? "emerald" : u.status === "SUSPENDED" ? "red" : "slate"}>{t.status[u.status as keyof typeof t.status] ?? u.status}</Pill>
            </span>
          </div>
          {u.memberships.map((m) => (
            <p key={m.org.nameKo} className="text-slate-700">
              {m.org.nameKo} · {dict.team.roles[m.role]}
            </p>
          ))}
          {u.candidate && <p className="text-slate-600">{fill(t.activity, { c: u.candidate.completeness, a: u.candidate._count.applications, e: u.candidate._count.engagements })}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Link href={`/${lang}/admin/audit?user=${u.id}`} className="text-xs font-medium text-brand-700 hover:underline">
              {t.history}
            </Link>
            {u.role !== "ADMIN" && u.status === "ACTIVE" && (
              <form action={suspendMember} className="flex flex-wrap gap-2">
                <input type="hidden" name="id" value={u.id} />
                <input name="note" required minLength={2} maxLength={1000} placeholder={t.reasonPh} aria-label={t.reasonPh} className="h-8 min-w-48 rounded-lg border px-2 text-xs" />
                <button className="h-8 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-600 hover:bg-red-50">{t.suspend}</button>
              </form>
            )}
            {u.role !== "ADMIN" && u.totpEnabledAt && (
              <form action={resetMemberTwoFactor} className="flex flex-wrap gap-2">
                <input type="hidden" name="id" value={u.id} />
                <input name="note" required minLength={2} maxLength={300} placeholder={dict.account.verifyNotePh} aria-label={dict.account.verifyNotePh} className="h-8 min-w-48 rounded-lg border px-2 text-xs" />
                <button className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>{dict.twoFactor.adminReset}</button>
              </form>
            )}
            {u.status === "SUSPENDED" && (
              <form action={liftSanction}>
                <input type="hidden" name="kind" value="USER" />
                <input type="hidden" name="id" value={u.id} />
                <button className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>{t.lift}</button>
              </form>
            )}
          </div>
        </Card>
      ))}
      <Pages page={page} pages={Math.ceil(total / PAGE)} href={href} dict={dict} />
    </div>
  );
}

function Pages({ page, pages, href, dict }: { page: number; pages: number; href: (p: number) => string; dict: Dictionary }) {
  if (pages <= 1) return null;
  return (
    <nav className="flex items-center justify-center gap-4 text-sm">
      {page > 1 && (
        <Link href={href(page - 1)} className="text-brand-700 hover:underline">
          {dict.hiring.prev}
        </Link>
      )}
      <span className="text-slate-500">
        {page} / {pages}
      </span>
      {page < pages && (
        <Link href={href(page + 1)} className="text-brand-700 hover:underline">
          {dict.hiring.next}
        </Link>
      )}
    </nav>
  );
}
