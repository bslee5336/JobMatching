import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireCandidate } from "@/lib/auth/org";
import { completenessOf, getCandidateProfile } from "@/lib/candidate";
import { removeLanguageScore } from "@/app/actions/profile";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, dateInput } from "@/lib/format";
import { FormSection } from "@/components/form";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { LanguageScoreForm, ProfileForm } from "@/components/ProfileForm";
import { Card } from "@/components/ui";
import { db } from "@/lib/db";
import { aiConfigured } from "@/lib/ai/claude";
import { hasAiConsent } from "@/lib/matching/engine";
import { AiConsentCard } from "@/components/MatchParts";
import { ExtractPanel } from "@/components/ExtractPanel";

export default async function ProfilePage({ params }: PageProps<"/[lang]/profile">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.profile.title} subtitle={dict.profile.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Profile lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Profile({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await requireCandidate(lang);
  const p = await getCandidateProfile(user.id);
  if (!p) notFound();
  const t = dict.profile;
  const { score, missing } = completenessOf(p);
  const [consent, lastApplied] = await Promise.all([
    hasAiConsent(user.id),
    db.profileExtraction.findFirst({ where: { candidateId: p.id, status: "APPLIED" }, orderBy: { createdAt: "desc" }, select: { id: true } }),
  ]);
  const configured = aiConfigured();

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-5">
        <AiConsentCard granted={consent} configured={configured} dict={dict} />
        {consent && configured && <ExtractPanel summary={p.summary ?? ""} dict={dict} />}
        <ProfileForm
          // AI 추출값을 반영하면 폼 기본값을 새로 읽도록 다시 마운트한다
          key={lastApplied?.id ?? "base"}
          dict={dict}
          values={{
            name: user.name,
            birthDate: dateInput(p.birthDate),
            residence: p.residence ?? "",
            phone: p.phone ?? "",
            summary: p.summary ?? "",
            highestEdu: p.highestEdu ?? "",
            experienceMonths: p.experienceMonths?.toString() ?? "",
            skills: p.skills.join(", "),
            goals: p.goals,
            workCountries: p.jobPreference?.workCountries ?? [],
            jobCategories: p.jobPreference?.jobCategories ?? [],
            minSalary: p.jobPreference?.minSalary?.toString() ?? "",
            salaryCurrency: p.jobPreference?.salaryCurrency ?? "",
            currentVisa: p.jobPreference?.currentVisa ?? "",
            studyLevels: p.studyPreference?.levels ?? [],
            majors: p.studyPreference?.majors.join(", ") ?? "",
            intake: p.studyPreference?.intake ?? "",
            budgetKrwPerYear: p.studyPreference?.budgetKrwPerYear?.toString() ?? "",
            provableFundsUsd: p.studyPreference?.provableFundsUsd?.toString() ?? "",
            gpa: p.studyPreference?.gpa?.toString() ?? "",
          }}
        />

        <FormSection title={t.sections.language}>
          {p.languageScores.length === 0 ? (
            <p className="mb-5 text-sm text-slate-500">{t.noScores}</p>
          ) : (
            <ul className="mb-5 divide-y rounded-xl border">
              {p.languageScores.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{dict.enums.langTest[s.test as keyof typeof dict.enums.langTest] ?? s.test}</span>
                    <span className="text-slate-700">{s.level ?? s.score}</span>
                    <span className="text-slate-400">· {date(s.takenAt, lang)}</span>
                    {s.verified !== "VERIFIED" && <Pill>{t.unverified}</Pill>}
                  </span>
                  <form action={removeLanguageScore}>
                    <input type="hidden" name="id" value={s.id} />
                    <button className="text-xs font-medium text-red-600 hover:underline">{t.remove}</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <LanguageScoreForm dict={dict} />
        </FormSection>
      </div>

      <Card className="p-5 lg:sticky lg:top-24">
        <p className="text-sm text-slate-500">{t.completeness}</p>
        <p className="mt-1 text-4xl font-extrabold text-brand-700">{score}%</p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${Math.max(score, 3)}%` }} />
        </div>
        {missing.length > 0 && (
          <>
            <p className="mt-5 text-xs font-semibold tracking-wide text-slate-500 uppercase">{t.missingTitle}</p>
            <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
              {missing.map((m) => (
                <li key={m} className="flex items-center gap-2">
                  <span className="size-1.5 rounded-full bg-amber-400" />
                  {t.missing[m]}
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
