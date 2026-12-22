import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { adminDecideGuardian } from "@/app/actions/guardian";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { ageOf, dateTime, fill } from "@/lib/format";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill, statusTone } from "@/components/Pill";
import { Card, btn, inputCls } from "@/components/ui";

// CA-10 운영자: 메일로 확인하지 못한 보호자 동의 요청을 직접(전화·서류) 확인해 처리
export default async function AdminGuardiansPage({ params }: PageProps<"/[lang]/admin/guardians">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.guardian.adminTitle} subtitle={dict.guardian.adminSubtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <List lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function List({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await requireAdmin(lang);
  const t = dict.guardian;
  const [pending, recent] = await Promise.all([
    db.guardianConsent.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, include: { candidate: { select: { birthDate: true, phone: true, user: { select: { name: true, email: true } } } } } }),
    db.guardianConsent.findMany({ where: { status: { not: "PENDING" } }, orderBy: { decidedAt: "desc" }, take: 20, include: { candidate: { select: { user: { select: { name: true } } } } } }),
  ]);
  return (
    <div className="space-y-8">
      {pending.length === 0 && <EmptyState>{t.adminEmpty}</EmptyState>}
      {pending.map((g) => (
        <Card key={g.id} className="space-y-3 p-5 text-sm">
          <p>
            <strong>{g.candidate.user.name}</strong> ({fill(t.age, { age: ageOf(g.candidate.birthDate) ?? "?" })}) · {g.candidate.user.email}
            {g.candidate.phone ? ` · ${g.candidate.phone}` : ""}
          </p>
          <p className="text-slate-600">
            {t.relations[g.relation as keyof typeof t.relations] ?? g.relation}: {g.guardianName} · {g.guardianEmail} · {dateTime(g.createdAt, lang)}
          </p>
          <form action={adminDecideGuardian} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="id" value={g.id} />
            <input name="note" required minLength={2} maxLength={500} placeholder={t.adminNotePh} className={`${inputCls} h-9 max-w-sm`} />
            <button name="decision" value="APPROVED" className={`${btn.base} ${btn.primary} h-9 px-3 text-xs`}>
              {t.approve}
            </button>
            <button name="decision" value="DECLINED" className={`${btn.base} ${btn.secondary} h-9 px-3 text-xs`}>
              {t.decline}
            </button>
          </form>
        </Card>
      ))}
      {recent.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{t.adminRecent}</h2>
          <Card className="divide-y text-sm">
            {recent.map((g) => (
              <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <span>
                  {g.candidate.user.name} · {g.guardianName}
                  {g.note ? <span className="text-xs text-slate-500"> · {g.note}</span> : null}
                </span>
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  {g.decidedAt ? dateTime(g.decidedAt, lang) : ""}
                  <Pill tone={statusTone(g.status === "APPROVED" ? "ACCEPTED" : g.status)}>{t.status[g.status as keyof typeof t.status] ?? g.status}</Pill>
                </span>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}
