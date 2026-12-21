import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth/org";
import { aiConfigured } from "@/lib/ai/claude";
import { aiToolsAllowed } from "@/lib/billing";
import { PlanNotice } from "@/components/PlanNotice";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { ChatPanel, type ChatLine } from "@/components/ChatPanel";
import { Alert } from "@/components/form";
import { Card, Icon, btn } from "@/components/ui";

// 기관·유학원 AI 도우미 (AI-05 / AI-11)
export default async function OrgAssistantPage({ params, searchParams }: PageProps<"/[lang]/org/assistant">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.orgAssistant.title} subtitle={dict.orgAssistant.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Assistant lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Assistant({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user, org } = await requireOrg(lang);
  const t = dict.orgAssistant;
  const persona = org.type === "STUDY_AGENCY" ? "AGENCY_ASSISTANT" : org.type === "COMPANY" || org.type === "UNIVERSITY" ? "ORG_ASSISTANT" : null;
  if (!persona) return <EmptyState>{dict.orgOpp.unsupported}</EmptyState>;
  if (org.verifyStatus !== "VERIFIED") return <Alert tone="info">{t.notVerified}</Alert>;
  if (!aiConfigured()) return <Alert tone="info">{dict.chat.unavailable}</Alert>;
  if (!aiToolsAllowed(org)) return <PlanNotice lang={lang} dict={dict} text={dict.billing.aiLocked} />;

  const sp = await searchParams;
  const selected = typeof sp.c === "string" ? sp.c : null;
  const conversations = await db.chatConversation.findMany({
    where: { userId: user.id, persona, expiresAt: { gt: new Date() } },
    orderBy: { updatedAt: "desc" },
    take: 20,
    select: { id: true, title: true, updatedAt: true, rating: true },
  });
  const current = selected ? conversations.find((c) => c.id === selected) : undefined;
  const lines: ChatLine[] = current
    ? (await db.chatMessage.findMany({ where: { conversationId: current.id }, orderBy: { seq: "asc" }, select: { role: true, text: true } }))
        .filter((m) => m.text.trim())
        .map((m) => ({ role: m.role as ChatLine["role"], text: m.text }))
    : [];
  const suggestions = persona === "AGENCY_ASSISTANT" ? t.agencySuggestions : org.type === "UNIVERSITY" ? t.univSuggestions : t.companySuggestions;

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-500">{t.privacy}</p>
      <div className="grid items-start gap-6 lg:grid-cols-[240px_1fr]">
        <Card className="p-3 max-lg:order-2">
          <Link href={`/${lang}/org/assistant`} className={`${btn.base} ${btn.secondary} ${btn.md} w-full`}>
            <Icon name="chat" className="size-4" />
            {dict.chat.newChat}
          </Link>
          {conversations.length > 0 && (
            <>
              <p className="mt-4 px-2 text-xs font-semibold text-slate-500">{dict.chat.history}</p>
              <ul className="mt-1 space-y-0.5">
                {conversations.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={`/${lang}/org/assistant?c=${c.id}`}
                      className={`block rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50 ${c.id === current?.id ? "bg-brand-50 text-brand-800" : "text-slate-700"}`}
                    >
                      <span className="block truncate">{c.title || "…"}</span>
                      <span className="text-[11px] text-slate-400">{date(c.updatedAt, lang)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
        <ChatPanel key={current?.id ?? "new"} lang={lang} dict={dict} initial={lines} conversationId={current?.id ?? null} initialRating={current?.rating ?? null} basePath="/org/assistant" suggestions={suggestions} />
      </div>
    </div>
  );
}
