import Link from "next/link";
import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { PERSONAS } from "@/lib/chat/agent";
import { aiConfigured, MODEL } from "@/lib/ai/claude";
import { summarizeCost } from "@/lib/domain/aiCost";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { daysAgo } from "@/lib/ops";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Card } from "@/components/ui";

// AD-04 AI 봇 관리: 비용(최근 30일, 추정), 만족도, 시스템 프롬프트 버전(읽기 전용 — 고치는 것은 코드 배포로), 안내 문서·대화 검토 바로가기
export default async function AdminAiPage({ params }: PageProps<"/[lang]/admin/ai">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.aiAdmin.title} subtitle={dict.aiAdmin.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <AiOverview lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

const usd = (n: number) => `$${n < 10 ? n.toFixed(3) : n.toFixed(2)}`;
const num = (n: number, lang: string) => n.toLocaleString(lang === "vi" ? "vi-VN" : lang === "en" ? "en-US" : "ko-KR");

async function AiOverview({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await requireAdmin(lang);
  const t = dict.aiAdmin;
  const since = daysAgo(30);
  const [runs, ratings, escalatedOpen, kbCount, kbEdited] = await Promise.all([
    db.aiRun.findMany({ where: { startedAt: { gte: since } }, select: { kind: true, model: true, status: true, inputTokens: true, outputTokens: true, cacheReadTokens: true, cacheWriteTokens: true, startedAt: true } }),
    db.chatConversation.groupBy({ by: ["rating"], where: { createdAt: { gte: since }, rating: { not: null } }, _count: true }),
    db.chatConversation.count({ where: { escalated: true, reviewedAt: null } }),
    db.knowledgeArticle.count(),
    db.knowledgeArticle.count({ where: { editedAt: { not: null } } }),
  ]);
  const s = summarizeCost(runs);
  const failed = runs.filter((r) => r.status === "ERROR" || r.status === "REFUSED").length;
  const up = ratings.find((r) => r.rating === 1)?._count ?? 0;
  const down = ratings.find((r) => r.rating === -1)?._count ?? 0;
  const maxDay = Math.max(0.0001, ...s.days.map(([, v]) => v));
  const kinds = t.kinds as Record<string, string>;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label={t.cost30} value={usd(s.total)} hint={s.unknown ? t.costUnknown : t.costHint} />
        <Stat label={t.runs30} value={num(runs.length, lang)} hint={fill(t.failed, { n: failed })} />
        <Stat label={t.satisfaction} value={up + down ? `${Math.round((up / (up + down)) * 100)}%` : "—"} hint={`👍 ${up} · 👎 ${down}`} />
        <Link href={`/${lang}/admin/conversations?tab=escalated`} className="block">
          <Stat label={t.escalated} value={String(escalatedOpen)} hint={t.toConversations} />
        </Link>
      </div>
      {!aiConfigured() && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{t.notConfigured}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">{t.byKind}</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1 font-medium">{t.kind}</th>
                <th className="py-1 text-right font-medium">{t.runs}</th>
                <th className="py-1 text-right font-medium">{t.tokens}</th>
                <th className="py-1 text-right font-medium">{t.cost}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {s.kinds.map((k) => (
                <tr key={k.kind}>
                  <td className="py-1.5">{kinds[k.kind] ?? k.kind}</td>
                  <td className="py-1.5 text-right">{num(k.runs, lang)}</td>
                  <td className="py-1.5 text-right text-xs text-slate-500">
                    {num(k.input, lang)} / {num(k.output, lang)}
                  </td>
                  <td className="py-1.5 text-right font-medium">{usd(k.usd)}</td>
                </tr>
              ))}
              {s.kinds.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-3 text-center text-slate-500">
                    {t.noRuns}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">{t.byDay}</h2>
          <div className="flex h-36 items-end gap-1" role="img" aria-label={t.byDay}>
            {s.days.map(([d, v]) => (
              <div key={d} className="flex-1" title={`${d} ${usd(v)}`}>
                <div className="rounded-t bg-violet-500" style={{ height: `${Math.max(2, (v / maxDay) * 136)}px` }} />
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">{fill(t.pricesNote, { model: MODEL })}</p>
        </Card>
      </div>

      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{t.knowledge}</h2>
          <Link href={`/${lang}/admin/knowledge`} className="text-sm font-medium text-brand-700 hover:underline">
            {fill(t.knowledgeLink, { n: kbCount, edited: kbEdited })} →
          </Link>
        </div>
        <h2 className="mt-4 mb-2 font-semibold">{t.prompts}</h2>
        <p className="mb-3 text-xs text-slate-500">{t.promptsHelp}</p>
        <div className="space-y-2">
          {Object.entries(PERSONAS).map(([name, p]) => (
            <details key={name} className="rounded-xl border p-3 text-sm">
              <summary className="cursor-pointer">
                <span className="font-medium">{(t.personas as Record<string, string>)[name] ?? name}</span>
                <span className="ml-2 font-mono text-xs text-slate-500">
                  #{createHash("sha256").update(p.system).digest("hex").slice(0, 12)} · {p.system.length} chars · {Object.keys(p.tools).length} tools
                </span>
              </summary>
              <p className="mt-2 text-xs text-slate-500">{Object.keys(p.tools).join(", ")}</p>
              <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-slate-50 p-3 text-xs whitespace-pre-wrap">{p.system}</pre>
            </details>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tracking-tight">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </Card>
  );
}
