import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireCandidate } from "@/lib/auth/org";
import { startLevelTest } from "@/app/actions/levelTest";
import { itemOf } from "@/lib/leveltest/bank";
import { GRACE_MS, LEVELS, PER_LEVEL, RETRY_DONE_DAYS, TEST_MINUTES, nextAttemptAt, optionOrder } from "@/lib/domain/levelTest";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, dateTime, fill } from "@/lib/format";
import { LevelTestRunner } from "@/components/LevelTestRunner";
import { Alert } from "@/components/form";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Card, btn } from "@/components/ui";

export default async function LevelTestPage({ params }: PageProps<"/[lang]/level-test">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.levelTest.title} subtitle={dict.levelTest.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <LevelTest lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function LevelTest({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await requireCandidate(lang);
  const profile = await db.candidateProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!profile) notFound();
  const t = dict.levelTest;
  const [last, done] = await Promise.all([
    db.levelTest.findFirst({ where: { candidateId: profile.id }, orderBy: { startedAt: "desc" } }),
    db.levelTest.findFirst({ where: { candidateId: profile.id, status: "DONE" }, orderBy: { startedAt: "desc" } }),
  ]);
  const now = new Date();

  if (last?.status === "IN_PROGRESS" && last.deadline.getTime() + GRACE_MS > now.getTime()) {
    // 정답 위치는 내보내지 않는다: 섞은 보기 글만 보낸다
    const questions = last.items
      .map(itemOf)
      .filter((i) => i !== null)
      .map((i) => ({ id: i.id, passage: i.passage, prompt: i.prompt, options: optionOrder(last.id, i.id).map((o) => i.options[o]) }));
    return <LevelTestRunner testId={last.id} lang={lang} remainingMs={Math.max(0, last.deadline.getTime() - now.getTime())} questions={questions} dict={dict} />;
  }

  // 마감이 지났는데 아직 닫히지 않은 시험은 시간 초과로 본다
  const effective = last?.status === "IN_PROGRESS" ? { ...last, status: "EXPIRED" } : last;
  const next = nextAttemptAt(effective, now);
  return (
    <div className="space-y-5">
      {effective?.status === "EXPIRED" && <Alert tone="info">{t.expired}</Alert>}
      {done && (
        <Card className="p-6">
          <p className="text-sm text-slate-500">
            {t.result} · {date(done.finishedAt ?? done.startedAt, lang)}
          </p>
          <p className="mt-1 text-3xl font-extrabold text-brand-700" data-level={done.level ?? 0}>
            {done.level ? fill(t.level, { n: done.level }) : t.belowOne}
          </p>
          <dl className="mt-5 space-y-2">
            {done.correct.map((c, i) => (
              <div key={i} className="flex items-center gap-3 text-sm">
                <dt className="w-16 text-slate-600">{fill(t.levelShort, { n: i + 1 })}</dt>
                <dd className="flex flex-1 items-center gap-3">
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <span className="block h-full rounded-full bg-brand-600" style={{ width: `${(c / PER_LEVEL) * 100}%` }} />
                  </span>
                  <span className="w-10 text-right text-xs text-slate-500">
                    {c}/{PER_LEVEL}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 text-sm leading-relaxed text-slate-600">{t.disclaimer}</p>
          <Link href={`/${lang}/profile`} className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline">
            {dict.nav.profile} →
          </Link>
        </Card>
      )}
      <Card className="space-y-4 p-6">
        <h2 className="font-semibold">{t.howTitle}</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
          <li>{fill(t.how1, { n: LEVELS * PER_LEVEL, min: TEST_MINUTES })}</li>
          <li>{t.how2}</li>
          <li>{fill(t.how3, { days: RETRY_DONE_DAYS })}</li>
        </ul>
        {!done && <p className="text-sm text-slate-600">{t.disclaimer}</p>}
        {next ? (
          <Alert tone="info">{fill(t.nextAt, { date: dateTime(next, lang) })}</Alert>
        ) : (
          <form action={startLevelTest}>
            <input type="hidden" name="lang" value={lang} />
            <button className={`${btn.base} ${btn.primary} ${btn.lg}`}>{t.start}</button>
          </form>
        )}
      </Card>
    </div>
  );
}
