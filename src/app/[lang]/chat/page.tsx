import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireCandidate } from "@/lib/auth/org";
import { aiConfigured } from "@/lib/ai/claude";
import { hasAiConsent } from "@/lib/matching/engine";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date } from "@/lib/format";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { AiConsentCard } from "@/components/MatchParts";
import { ChatPanel, type ChatLine } from "@/components/ChatPanel";
import { Alert } from "@/components/form";
import { Card, Icon, btn } from "@/components/ui";

export default async function ChatPage({ params, searchParams }: PageProps<"/[lang]/chat">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.chat.title} subtitle={dict.chat.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Chat lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Chat({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireCandidate(lang);
  const t = dict.chat;
  const sp = await searchParams;
  const selected = typeof sp.c === "string" ? sp.c : null;
  const [consent, conversations] = await Promise.all([
    hasAiConsent(user.id),
    db.chatConversation.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { updatedAt: "desc" }, take: 20, select: { id: true, title: true, updatedAt: true, rating: true } }),
  ]);
  const configured = aiConfigured();
  const current = selected ? conversations.find((c) => c.id === selected) : undefined;
  const lines: ChatLine[] = current
    ? (await db.chatMessage.findMany({ where: { conversationId: current.id }, orderBy: { seq: "asc" }, select: { role: true, text: true } }))
        .filter((m) => m.text.trim())
        .map((m) => ({ role: m.role as ChatLine["role"], text: m.text }))
    : [];

  if (!consent || !configured) {
    return (
      <div className="space-y-4">
        {!configured && <Alert tone="info">{t.unavailable}</Alert>}
        {!consent && <AiConsentCard granted={false} configured={configured} dict={dict} />}
      </div>
    );
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[240px_1fr]">
      <Card className="p-3 max-lg:order-2">
        <Link href={`/${lang}/chat`} className={`${btn.base} ${btn.secondary} ${btn.md} w-full`}>
          <Icon name="chat" className="size-4" />
          {t.newChat}
        </Link>
        {conversations.length > 0 && (
          <>
            <p className="mt-4 px-2 text-xs font-semibold text-slate-500">{t.history}</p>
            <ul className="mt-1 space-y-0.5">
              {conversations.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/${lang}/chat?c=${c.id}`}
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
      {/* 대화를 바꾸면 패널 상태를 새로 시작한다 */}
      <ChatPanel key={current?.id ?? "new"} lang={lang} dict={dict} initial={lines} conversationId={current?.id ?? null} initialRating={current?.rating ?? null} />
    </div>
  );
}
