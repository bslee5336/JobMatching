import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { reviewDocument } from "@/app/actions/documents";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, dateTime } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card, btn, inputCls } from "@/components/ui";

// 운영자 서류 검증 대기열: 원본을 열어 프로필 값과 맞는지 확인 → 검증(성적·학력·경력에 표시) 또는 사유와 함께 거절
export default async function AdminDocumentsPage({ params }: PageProps<"/[lang]/admin/documents">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.docsAdmin.title} subtitle={dict.docsAdmin.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Queue lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Queue({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await requireAdmin(lang);
  const t = dict.docsAdmin;
  const d = dict.docs;
  const e = dict.enums;
  const [pending, recent] = await Promise.all([
    db.candidateDocument.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 100,
      include: { languageScore: true, candidate: { select: { highestEdu: true, experienceMonths: true, user: { select: { name: true, email: true } } } } },
    }),
    db.candidateDocument.findMany({ where: { status: { not: "PENDING" } }, orderBy: { reviewedAt: "desc" }, take: 20, include: { candidate: { select: { user: { select: { name: true } } } } } }),
  ]);

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
          {t.pending} ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <EmptyState>{t.empty}</EmptyState>
        ) : (
          pending.map((doc) => {
            const s = doc.languageScore;
            const claim =
              doc.kind === "LANG_CERT" && s
                ? `${e.langTest[s.test as keyof typeof e.langTest] ?? s.test} ${s.level ?? s.score} · ${date(s.takenAt, lang)}`
                : doc.kind === "DIPLOMA" || doc.kind === "TRANSCRIPT"
                  ? doc.candidate.highestEdu
                    ? e.edu[doc.candidate.highestEdu as keyof typeof e.edu]
                    : "—"
                  : doc.kind === "CAREER_CERT"
                    ? `${doc.candidate.experienceMonths ?? 0} ${t.months}`
                    : null;
            return (
              <Card key={doc.id} className="space-y-3 p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      {doc.candidate.user.name} <span className="font-normal text-slate-500">· {doc.candidate.user.email}</span>
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <Pill>{d.kinds[doc.kind as keyof typeof d.kinds] ?? doc.kind}</Pill>
                      <a href={`/api/documents/${doc.id}`} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 hover:underline">
                        {doc.title}
                      </a>
                      · {dateTime(doc.createdAt, lang)}
                    </p>
                  </div>
                  {claim && (
                    <p className="rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
                      {t.claimed}: <strong>{claim}</strong>
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <form action={reviewDocument}>
                    <input type="hidden" name="id" value={doc.id} />
                    <input type="hidden" name="decision" value="VERIFIED" />
                    <button className={`${btn.base} ${btn.primary} h-8 px-3 text-xs`}>{t.verify}</button>
                  </form>
                  <form action={reviewDocument} className="flex flex-1 items-center gap-2">
                    <input type="hidden" name="id" value={doc.id} />
                    <input type="hidden" name="decision" value="REJECTED" />
                    <input name="note" required maxLength={500} placeholder={t.reasonPh} aria-label={t.reasonPh} className={`${inputCls} h-8 max-w-sm flex-1 text-xs`} />
                    <button className={`${btn.base} h-8 border border-red-200 bg-white px-3 text-xs text-red-600 hover:bg-red-50`}>{t.reject}</button>
                  </form>
                </div>
              </Card>
            );
          })
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{t.recent}</h2>
        {recent.length === 0 ? (
          <EmptyState>{t.noRecent}</EmptyState>
        ) : (
          <Card className="divide-y text-sm">
            {recent.map((doc) => (
              <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <span>
                  {doc.candidate.user.name} · {d.kinds[doc.kind as keyof typeof d.kinds] ?? doc.kind}
                </span>
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  <Pill tone={doc.status === "VERIFIED" ? "emerald" : "red"}>{d.status[doc.status as keyof typeof d.status]}</Pill>
                  {doc.reviewedAt ? date(doc.reviewedAt, lang) : ""}
                </span>
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}
