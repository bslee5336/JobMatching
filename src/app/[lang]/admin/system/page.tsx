import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { clearErrors } from "@/app/actions/ops";
import { healthReport } from "@/lib/ops";
import { aiConfigured } from "@/lib/ai/claude";
import { mailConfigured } from "@/lib/notify/mail";
import { pushConfigured } from "@/lib/notify/push";
import { EMBED_MODEL } from "@/lib/matching/embedding";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card, btn } from "@/components/ui";

// 운영 상태: DB·디스크·백업·작업 대기열·설정·최근 오류 (Phase 5)
export default async function AdminSystemPage({ params }: PageProps<"/[lang]/admin/system">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.system.title} subtitle={dict.system.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <SystemStatus lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

function Row({ label, ok, value }: { label: string; ok: boolean | null; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 py-2 text-sm last:border-0">
      <span className="text-slate-600">{label}</span>
      <span className="flex items-center gap-2">
        <span className="text-slate-900">{value}</span>
        {ok !== null && <Pill tone={ok ? "emerald" : "red"}>{ok ? "OK" : "!"}</Pill>}
      </span>
    </div>
  );
}

async function SystemStatus({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await requireAdmin(lang);
  const t = dict.system;
  const [h, errors, embeddings] = await Promise.all([
    healthReport(),
    db.errorLog.findMany({ orderBy: { lastAt: "desc" }, take: 50 }),
    db.embedding.count({ where: { model: EMBED_MODEL } }),
  ]);
  const on = (b: boolean) => (b ? t.on : t.off);
  const whisper = Boolean(process.env.WHISPER_BIN && process.env.WHISPER_MODEL);
  return (
    <div className="space-y-6">
      <div className="grid gap-6 md:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-2 font-semibold">{t.health}</h2>
          <Row label={t.db} ok={h.db.ok} value={`${h.db.ms} ms`} />
          <Row label={t.disk} ok={h.disk?.ok ?? null} value={h.disk ? `${h.disk.freeGb} GB` : "?"} />
          <Row label={t.dataDir} ok={h.dataWritable} value={h.dataWritable ? t.writable : t.notWritable} />
          <Row label={t.backup} ok={h.backup.ok} value={h.backup.at ? `${dateTime(new Date(h.backup.at), lang)} (${h.backup.ageHours}h)` : t.never} />
          <Row label={t.transcripts} ok={h.queues.transcriptFailed === 0} value={`${h.queues.transcriptPending} / ${t.failed} ${h.queues.transcriptFailed}`} />
          <Row label={t.embeddings} ok={null} value={`${embeddings} / ${t.missing} ${h.queues.embeddingsMissing}`} />
        </Card>
        <Card className="p-5">
          <h2 className="mb-2 font-semibold">{t.config}</h2>
          <Row label={t.ai} ok={null} value={on(aiConfigured())} />
          <Row label={t.mail} ok={null} value={on(mailConfigured())} />
          <Row label={t.push} ok={null} value={on(pushConfigured())} />
          <Row label={t.whisper} ok={null} value={on(whisper)} />
          <Row label={t.embedModel} ok={null} value={EMBED_MODEL.split("/")[1]} />
          <Row label={t.billingBank} ok={null} value={on(Boolean(process.env.BILLING_BANK_INFO))} />
        </Card>
      </div>

      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-semibold">{t.errors}</h2>
          {errors.length > 0 && (
            <form action={clearErrors}>
              <button className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>{t.clearAll}</button>
            </form>
          )}
        </div>
        {errors.length === 0 ? (
          <EmptyState>{t.noErrors}</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {errors.map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="break-words font-mono text-xs text-slate-800">{e.message}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <Pill tone="slate">{e.kind}</Pill> {e.path ?? ""} · ×{e.count} · {dateTime(e.lastAt, lang)}
                    {e.digest ? ` · ${e.digest}` : ""}
                  </p>
                </div>
                <form action={clearErrors}>
                  <input type="hidden" name="id" value={e.id} />
                  <button className="text-xs font-medium text-slate-500 hover:text-red-600">{t.clear}</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
