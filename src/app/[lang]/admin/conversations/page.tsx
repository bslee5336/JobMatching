import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card } from "@/components/ui";

// AD-04 대화 검토: 사람 이관(처리 전) · 👎 평가 · 최근 대화 표본. 내용을 열면 열람 기록이 남는다
const TABS = ["escalated", "down", "recent"] as const;

export default async function AdminConversationsPage({ params, searchParams }: PageProps<"/[lang]/admin/conversations">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.convAdmin.title} subtitle={dict.convAdmin.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <List lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin(lang);
  const t = dict.convAdmin;
  const sp = await searchParams;
  const tab = TABS.find((x) => x === sp.tab) ?? "escalated";
  const where = tab === "escalated" ? { escalated: true, reviewedAt: null } : tab === "down" ? { rating: -1 } : {};
  const [rows, counts] = await Promise.all([
    db.chatConversation.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: { id: true, title: true, persona: true, locale: true, escalated: true, rating: true, reviewedAt: true, updatedAt: true, user: { select: { name: true } }, _count: { select: { messages: true } } },
    }),
    Promise.all([db.chatConversation.count({ where: { escalated: true, reviewedAt: null } }), db.chatConversation.count({ where: { rating: -1 } })]),
  ]);
  const n = { escalated: counts[0], down: counts[1], recent: null };
  return (
    <div className="space-y-4">
      <nav className="flex gap-2">
        {TABS.map((x) => (
          <Link key={x} href={`/${lang}/admin/conversations?tab=${x}`} className={`rounded-full border px-3 py-1.5 text-sm ${x === tab ? "border-brand-500 bg-brand-50 text-brand-800" : "bg-white text-slate-700 hover:bg-slate-50"}`}>
            {t.tabs[x]}
            {n[x] !== null && ` (${n[x]})`}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState>{t.empty}</EmptyState>
      ) : (
        <Card className="divide-y">
          {rows.map((c) => (
            <Link key={c.id} href={`/${lang}/admin/conversations/${c.id}`} className="flex flex-wrap items-center gap-2 px-4 py-3 hover:bg-slate-50">
              {c.escalated && <Pill tone={c.reviewedAt ? "slate" : "red"}>{c.reviewedAt ? t.resolved : t.escalatedPill}</Pill>}
              {c.rating === -1 && <span>👎</span>}
              {c.rating === 1 && <span>👍</span>}
              <span className="min-w-0 flex-1 truncate font-medium">{c.title || "—"}</span>
              <span className="text-xs text-slate-500">
                {(dict.aiAdmin.personas as Record<string, string>)[c.persona] ?? c.persona} · {c.user.name} · {c.locale.toUpperCase()} · {c._count.messages}
              </span>
              <span className="text-xs text-slate-400">{dateTime(c.updatedAt, lang)}</span>
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}
