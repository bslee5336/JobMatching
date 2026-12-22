import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/guards";
import { getMyOrg } from "@/lib/auth/org";
import { canMessage } from "@/lib/domain/workflow";
import { loadOpportunityMap, orgName } from "@/lib/opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill, statusTone } from "@/components/Pill";
import { Card, Icon } from "@/components/ui";

export default async function MessagesPage({ params }: PageProps<"/[lang]/messages">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.messages.title} subtitle={dict.messages.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Threads lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

type Row = { href: string; title: string; counterpart: string; status: string; statusLabel: string; last?: { body: string; at: Date } };

async function Threads({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await requireUser(lang);
  const e = dict.enums;
  const org = user.role === "ORG_MEMBER" ? await getMyOrg(user.id) : null;
  const profile = user.role === "CANDIDATE" ? await db.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true } }) : null;
  if (!org && !profile) return <EmptyState>{dict.messages.empty}</EmptyState>;

  const lastMsg = { orderBy: { createdAt: "desc" as const }, take: 1, select: { body: true, createdAt: true, attachment: { select: { title: true, file: true } } } };
  const preview = (m: { body: string; attachment: { title: string } | null }) => (m.attachment ? `📎 ${m.attachment.title}` : m.body);
  const [apps, engs] = await Promise.all([
    db.application.findMany({
      where: profile ? { candidateId: profile.id } : { orgId: org!.id, status: { not: "PENDING_STUDENT" } },
      include: { messages: lastMsg, org: { select: { nameKo: true, nameVi: true, nameEn: true } }, candidate: { select: { user: { select: { name: true } } } } },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    db.agencyEngagement.findMany({
      where: profile ? { candidateId: profile.id } : { agencyOrgId: org!.id },
      include: { messages: lastMsg, service: { select: { title: true } }, agency: { select: { nameKo: true, nameVi: true, nameEn: true } }, candidate: { select: { user: { select: { name: true } } } } },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
  ]);
  const opps = await loadOpportunityMap(apps);
  const rows: Row[] = [
    ...apps
      .filter((a) => canMessage("app", a.status))
      .map((a) => ({
        href: `/${lang}/messages/app/${a.id}`,
        title: opps.get(a.oppId)?.data.title ?? "—",
        counterpart: profile ? orgName(a.org, lang) : a.candidate.user.name,
        status: a.status,
        statusLabel: e.appStatus[a.status as keyof typeof e.appStatus] ?? a.status,
        last: a.messages[0] && { body: preview(a.messages[0]), at: a.messages[0].createdAt },
      })),
    ...engs
      .filter((g) => canMessage("eng", g.status))
      .map((g) => ({
        href: `/${lang}/messages/eng/${g.id}`,
        title: g.service.title,
        counterpart: profile ? orgName(g.agency, lang) : g.candidate.user.name,
        status: g.status,
        statusLabel: e.engStatus[g.status as keyof typeof e.engStatus] ?? g.status,
        last: g.messages[0] && { body: preview(g.messages[0]), at: g.messages[0].createdAt },
      })),
  ].sort((a, b) => (b.last?.at.getTime() ?? 0) - (a.last?.at.getTime() ?? 0));

  if (rows.length === 0) return <EmptyState>{dict.messages.empty}</EmptyState>;
  return (
    <Card className="divide-y">
      {rows.map((r) => (
        <Link key={r.href} href={r.href} className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50">
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700">
            <Icon name="chat" className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-900">{r.counterpart}</span>
              <Pill tone={statusTone(r.status)}>{r.statusLabel}</Pill>
            </span>
            <span className="block truncate text-xs text-slate-500">{r.title}</span>
            <span className="mt-1 block truncate text-sm text-slate-600">{r.last ? r.last.body : dict.messages.noMessages}</span>
          </span>
          {r.last && <span className="shrink-0 text-xs text-slate-400">{dateTime(r.last.at, lang)}</span>}
        </Link>
      ))}
    </Card>
  );
}
