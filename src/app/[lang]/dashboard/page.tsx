import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/guards";
import type { CurrentUser } from "@/lib/auth/session";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { StatusBadge } from "@/components/StatusBadge";
import { Card, Icon, btn, type IconName } from "@/components/ui";

export default async function DashboardPage({ params }: PageProps<"/[lang]/dashboard">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-6">
      <div className="h-24 rounded-2xl bg-slate-200/70" />
      <div className="grid gap-5 md:grid-cols-2">
        <div className="h-48 rounded-2xl bg-slate-200/70" />
        <div className="h-48 rounded-2xl bg-slate-200/70" />
      </div>
    </div>
  );
}

async function Dashboard({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await requireUser(lang);
  const t = dict.dashboard;
  const x = dict.dashboardExtra;

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-brand-700 to-brand-900 p-6 text-white sm:p-8">
        <div className="bg-grid absolute inset-0 opacity-50" />
        <div className="relative flex items-center gap-4">
          <span className="grid size-14 place-items-center rounded-2xl bg-white/15 text-2xl font-bold">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-200">{x.roleLabel[user.role]}</span>
            <h1 className="text-2xl font-bold">{t.welcome.replace("{name}", user.name)}</h1>
          </div>
        </div>
      </div>

      {user.role === "CANDIDATE" && <CandidateHome dict={dict} />}
      {user.role === "ORG_MEMBER" && <OrgHome user={user} dict={dict} />}
      {user.role === "ADMIN" && <AdminHome lang={lang} dict={dict} />}
    </div>
  );
}

function CandidateHome({ dict }: { dict: Dictionary }) {
  const t = dict.dashboard;
  const x = dict.dashboardExtra;
  const icons: IconName[] = ["user", "clipboard", "sparkles"];
  const completeness = 0;

  return (
    <div className="grid gap-5 md:grid-cols-[1fr_1.4fr]">
      <Card className="p-6">
        <h2 className="font-semibold">{t.candidateTitle}</h2>
        <p className="mt-4 text-sm text-slate-500">{x.completeness}</p>
        <div className="mt-2 flex items-end gap-2">
          <span className="text-4xl font-extrabold text-brand-700">{completeness}%</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.max(completeness, 3)}%` }} />
        </div>
        <p className="mt-4 text-sm leading-relaxed text-slate-600">{t.candidateNext}</p>
      </Card>

      <Card className="p-6">
        <h2 className="font-semibold">{x.stepsTitle}</h2>
        <ol className="mt-4 space-y-3">
          {x.steps.map((label, i) => (
            <li key={label} className="flex items-center gap-4 rounded-xl border p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <Icon name={icons[i]} />
              </span>
              <span className="flex-1 font-medium">{label}</span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">{x.soon}</span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

async function OrgHome({ user, dict }: { user: CurrentUser; dict: Dictionary }) {
  const t = dict.dashboard;
  const x = dict.dashboardExtra;
  const memberships = await db.orgMember.findMany({ where: { userId: user.id }, include: { org: true } });

  if (memberships.length === 0) return <Card className="p-6 text-sm text-slate-600">{t.noOrg}</Card>;

  return (
    <div className="space-y-5">
      {memberships.map(({ org }) => {
        const stage = org.verifyStatus === "VERIFIED" ? 3 : 2;
        const rejected = org.verifyStatus === "REJECTED";
        return (
          <Card key={org.id} className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <span className="grid size-12 place-items-center rounded-xl bg-slate-100 text-slate-600">
                  <Icon name={org.type === "UNIVERSITY" ? "graduation" : org.type === "COMPANY" ? "building" : "users"} />
                </span>
                <div>
                  <p className="text-lg font-semibold">{org.nameKo}</p>
                  <p className="text-sm text-slate-500">
                    {dict.roles[org.type].label} · {dict.countries[org.country as "KR" | "VN"] ?? org.country} {org.region}
                  </p>
                </div>
              </div>
              <StatusBadge status={org.verifyStatus} label={t.status[org.verifyStatus]} />
            </div>

            <ol className="mt-6 grid grid-cols-3 gap-2">
              {x.timeline.map((label, i) => {
                const done = i + 1 < stage || (i + 1 === stage && org.verifyStatus === "VERIFIED");
                const current = i + 1 === stage && !done;
                return (
                  <li key={label} className="space-y-2">
                    <div
                      className={`h-1.5 rounded-full ${
                        done ? "bg-emerald-500" : current ? (rejected ? "bg-red-400" : "bg-amber-400") : "bg-slate-200"
                      }`}
                    />
                    <p className={`text-xs font-medium ${done || current ? "text-slate-800" : "text-slate-400"}`}>{label}</p>
                  </li>
                );
              })}
            </ol>

            <p
              className={`mt-5 rounded-xl px-4 py-3 text-sm ${
                rejected ? "bg-red-50 text-red-800" : org.verifyStatus === "VERIFIED" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"
              }`}
            >
              {org.verifyStatus === "PENDING" && t.pendingNote}
              {org.verifyStatus === "VERIFIED" && t.verifiedNote}
              {rejected && `${t.rejectedNote}: ${org.reviewNote ?? "-"}`}
            </p>
          </Card>
        );
      })}
    </div>
  );
}

async function AdminHome({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const pending = await db.organization.count({ where: { verifyStatus: "PENDING" } });
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
      <div className="flex items-center gap-4">
        <span className="grid size-12 place-items-center rounded-xl bg-amber-50 text-amber-600">
          <Icon name="shield" />
        </span>
        <div>
          <p className="text-sm text-slate-500">{dict.dashboardExtra.statsPending}</p>
          <p className="text-3xl font-extrabold">{pending}</p>
        </div>
      </div>
      <Link href={`/${lang}/admin/orgs`} className={`${btn.base} ${btn.primary} ${btn.md}`}>
        {dict.dashboard.adminLink}
        <Icon name="arrow" className="size-4" />
      </Link>
    </Card>
  );
}
