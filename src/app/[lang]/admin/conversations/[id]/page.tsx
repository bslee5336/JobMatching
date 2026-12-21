import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { after } from "next/server";
import { db } from "@/lib/db";
import { allow } from "@/lib/ratelimit";
import { requireAdmin } from "@/lib/auth/guards";
import { reviewConversation } from "@/app/actions/chatReview";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card, btn } from "@/components/ui";
import { textareaCls } from "@/components/form";

// AD-04 대화 한 건 검토 (열람은 감사 기록). 이관된 대화는 답변을 남기면 사용자에게 알림
export default function AdminConversationPage({ params }: PageProps<"/[lang]/admin/conversations/[id]">) {
  // [id]는 요청 시점에만 알 수 있으므로 params는 Suspense 안에서 읽는다
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <View params={params} />
      </Suspense>
    </div>
  );
}

async function View({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang, id } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const admin = await requireAdmin(lang);
  const t = dict.convAdmin;
  const c = await db.chatConversation.findUnique({ where: { id }, include: { user: { select: { name: true, role: true } }, messages: { orderBy: { seq: "asc" }, select: { id: true, role: true, text: true, content: true, createdAt: true } } } });
  if (!c) notFound();
  // 열람 기록 (AD-04): 한 요청에서 화면이 두 번 그려져도 1분에 한 번만 남긴다
  after(async () => {
    if (await allow(`chatview:${admin.id}:${id}`, 1, 60)) await db.auditLog.create({ data: { actorId: admin.id, action: "CHAT_VIEWED", target: `ChatConversation:${id}` } });
  });
  const escalations = c.escalated ? await db.auditLog.findMany({ where: { action: "CHAT_ESCALATED", target: `ChatConversation:${id}` }, orderBy: { at: "asc" }, select: { meta: true, at: true } }) : [];
  // 도구 호출 이름 (내용 대신)
  const toolsOf = (content: unknown) =>
    Array.isArray(content) ? content.filter((b): b is { type: string; name: string } => !!b && typeof b === "object" && (b as { type?: string }).type === "tool_use").map((b) => b.name) : [];

  return (
    <div className="space-y-5">
      <Link href={`/${lang}/admin/conversations`} className="text-sm text-slate-500 hover:text-slate-800">
        ← {t.title}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{c.title || "—"}</h1>
        {c.escalated && <Pill tone={c.reviewedAt ? "slate" : "red"}>{c.reviewedAt ? t.resolved : t.escalatedPill}</Pill>}
        {c.rating && <span title={c.ratingNote ?? ""}>{c.rating === 1 ? "👍" : "👎"}</span>}
      </div>
      <p className="text-sm text-slate-500">
        {(dict.aiAdmin.personas as Record<string, string>)[c.persona] ?? c.persona} · {c.user.name} · {c.locale.toUpperCase()} · {dateTime(c.createdAt, lang)}
      </p>
      {escalations.map((e, i) => (
        <p key={i} className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-800">
          {t.reason}: {String((e.meta as { reason?: string } | null)?.reason ?? "")}
        </p>
      ))}
      <Card className="space-y-3 p-5">
        {c.messages
          .filter((m) => m.text || toolsOf(m.content).length)
          .map((m) => (
            <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${m.role === "user" ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-800"}`}>
                {m.text}
                {toolsOf(m.content).length > 0 && <p className="mt-1 font-mono text-[11px] opacity-70">⚙ {toolsOf(m.content).join(", ")}</p>}
              </div>
            </div>
          ))}
      </Card>
      <Card className="p-5">
        {c.reviewedAt && (
          <p className="mb-3 text-sm text-slate-600">
            {t.reviewedAt} {dateTime(c.reviewedAt, lang)}
            {c.reviewNote && <> — {c.reviewNote}</>}
          </p>
        )}
        <form action={reviewConversation} className="space-y-3">
          <input type="hidden" name="id" value={c.id} />
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-slate-700">{t.note}</span>
            <textarea name="note" rows={3} maxLength={2000} defaultValue={c.reviewNote ?? ""} className={textareaCls} />
          </label>
          {c.escalated && (
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" name="reply" defaultChecked={!c.reviewedAt} className="size-4 accent-brand-600" />
              <span>{t.reply}</span>
            </label>
          )}
          <button className={`${btn.base} ${btn.primary} ${btn.md}`}>{c.escalated ? t.resolve : t.markReviewed}</button>
        </form>
      </Card>
    </div>
  );
}
