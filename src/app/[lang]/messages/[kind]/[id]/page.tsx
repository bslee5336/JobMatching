import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/guards";
import { aiConfigured } from "@/lib/ai/claude";
import { hasAiConsent } from "@/lib/matching/engine";
import { isThreadKind, loadThread, threadWhere } from "@/lib/messages";
import { ReportButton } from "@/components/ReportButton";
import { MeetingPanel } from "@/components/MeetingPanel";
import { AttachButton } from "@/components/AttachButton";
import { deleteAttachment, translateMessage } from "@/app/actions/messages";
import { orgName } from "@/lib/opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { PageSkeleton } from "@/components/PageHeader";
import { MessageComposer } from "@/components/MessageComposer";
import { Alert } from "@/components/form";
import { Card, Icon, btn } from "@/components/ui";

export default function ThreadPage({ params }: PageProps<"/[lang]/messages/[kind]/[id]">) {
  // [kind]/[id]는 요청 시점에만 알 수 있으므로 params는 Suspense 안에서 읽는다
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <Thread params={params} />
      </Suspense>
    </div>
  );
}

async function Thread({ params }: { params: Promise<{ lang: string; kind: string; id: string }> }) {
  const { lang, kind, id } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return <ThreadView lang={lang} dict={dict} kind={kind} id={id} />;
}

async function ThreadView({ lang, dict, kind, id }: { lang: Locale; dict: Dictionary; kind: string; id: string }) {
  const user = await requireUser(lang);
  if (!isThreadKind(kind)) notFound();
  const t = await loadThread(kind, id, user);
  if (!t) notFound();
  const m = dict.messages;
  const messages = await db.message.findMany({ where: threadWhere(kind, id), orderBy: { createdAt: "asc" }, include: { attachment: true, sender: { select: { id: true, name: true, role: true } } } });
  const ai = aiConfigured();
  // 후보자가 쓴 메시지는 그 후보자가 AI 처리에 동의했을 때만 번역할 수 있다
  const candidateConsent = ai ? await hasAiConsent(t.candidateUserId) : false;
  const counterpart = t.side === "CANDIDATE" ? orgName(t.org, lang) : t.candidateName;
  const orgCountry = (await db.organization.findUnique({ where: { id: t.org.id }, select: { country: true } }))?.country ?? "KR";

  return (
    <div className="space-y-5">
      <div>
        <Link href={`/${lang}/messages`} className="text-sm text-slate-500 hover:text-slate-800">
          ← {m.title}
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{counterpart}</h1>
        <p className="text-sm text-slate-500">{t.title}</p>
        <div className="mt-2">
          <ReportButton targetType="THREAD" targetId={`${kind}:${id}`} dict={dict} />
        </div>
      </div>

      <MeetingPanel t={t} lang={lang} dict={dict} orgCountry={orgCountry} />

      <Card className="space-y-4 p-5">
        {messages.length === 0 && <p className="text-center text-sm text-slate-500">{m.noMessages}</p>}
        {messages.map((msg) => {
          const mine = msg.sender.id === user.id;
          const tr = ((msg.translations ?? {}) as Record<string, string>)[lang];
          const canTranslate = ai && !!msg.body && !mine && !tr && (msg.sender.role !== "CANDIDATE" || candidateConsent);
          return (
            <div key={msg.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] space-y-1 rounded-2xl px-4 py-2.5 text-sm ${mine ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-800"}`}>
                {tr ? (
                  <>
                    <p className="whitespace-pre-wrap">{tr}</p>
                    <details className="text-xs opacity-80">
                      <summary className="cursor-pointer">{m.original}</summary>
                      <p className="mt-1 whitespace-pre-wrap">{msg.body}</p>
                    </details>
                  </>
                ) : (
                  msg.body && <p className="whitespace-pre-wrap">{msg.body}</p>
                )}
                {msg.attachment &&
                  (msg.attachment.file ? (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <a href={`/api/messages/attachments/${msg.attachment.id}`} target="_blank" rel="noopener noreferrer" className="font-medium break-all underline underline-offset-2">
                        📎 {msg.attachment.title}
                      </a>
                      <span className="text-xs opacity-75">{Math.max(1, Math.round(msg.attachment.size / 1024))} KB</span>
                      {mine && (
                        <form action={deleteAttachment}>
                          <input type="hidden" name="id" value={msg.attachment.id} />
                          <button className="text-xs underline opacity-80 hover:opacity-100">{dict.profile.remove}</button>
                        </form>
                      )}
                    </div>
                  ) : (
                    <p className="break-all italic opacity-75">
                      {msg.attachment.title} — {dict.attach.deleted}
                    </p>
                  ))}
                <div className={`flex items-center gap-2 text-[11px] ${mine ? "text-white/70" : "text-slate-400"}`}>
                  <span>
                    {mine ? m.you : msg.sender.name} · {dateTime(msg.createdAt, lang)}
                  </span>
                  {canTranslate && (
                    <form action={translateMessage}>
                      <input type="hidden" name="messageId" value={msg.id} />
                      <input type="hidden" name="lang" value={lang} />
                      <button className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                        <Icon name="translate" className="size-3.5" />
                        {m.translate}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </Card>

      {t.open ? (
        <Card className="space-y-3 p-5">
          <MessageComposer kind={kind} id={id} dict={dict} />
          <AttachButton kind={kind} id={id} dict={dict} />
          {ai && <p className="text-xs text-slate-500">{m.aiNotice}</p>}
        </Card>
      ) : (
        <Alert tone="info">{m.closed}</Alert>
      )}
      <p className="text-xs text-slate-400">
        <Link href={t.side === "CANDIDATE" ? `/${lang}/my/applications` : `/${lang}/org/applications`} className={`${btn.base} ${btn.ghost} h-8 px-2 text-xs`}>
          {m.backToApplications}
        </Link>
      </p>
    </div>
  );
}
