import Link from "next/link";
import { notFound } from "next/navigation";
import { INTERNAL_TEST } from "@/lib/domain/levelTest";
import { Suspense } from "react";
import { requireCandidate } from "@/lib/auth/org";
import { completenessOf, getCandidateProfile } from "@/lib/candidate";
import { removeLanguageScore, removeVideo } from "@/app/actions/profile";
import { VideoUpload } from "@/components/VideoUpload";
import { DocumentUpload } from "@/components/DocumentUpload";
import { VideoPlayer } from "@/components/VideoPlayer";
import { DocumentList } from "@/components/DocumentList";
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
import { CvUpload } from "@/components/CvUpload";
import { GuardianSection } from "@/components/GuardianSection";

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
  const [consent, lastApplied, docs, transcript] = await Promise.all([
    hasAiConsent(user.id),
    db.profileExtraction.findFirst({ where: { candidateId: p.id, status: "APPLIED" }, orderBy: { createdAt: "desc" }, select: { id: true } }),
    db.candidateDocument.findMany({ where: { candidateId: p.id }, orderBy: { createdAt: "desc" } }),
    db.videoTranscript.findUnique({ where: { candidateId: p.id } }),
  ]);
  const configured = aiConfigured();
  const resume = docs.find((d) => d.kind === "RESUME");

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-5">
        <CvUpload lang={lang} dict={dict} aiOn={consent && configured} current={p.cvUploadedAt && resume ? { title: resume.title, date: date(p.cvUploadedAt, lang) } : null} />
        <AiConsentCard granted={consent} configured={configured} dict={dict} />
        {consent && configured && <ExtractPanel summary={p.summary ?? ""} dict={dict} />}
        <ProfileForm
          // AI 추출값을 반영하면 폼 기본값을 새로 읽도록 다시 마운트한다
          key={`${lastApplied?.id ?? "base"}:${p.cvUploadedAt?.getTime() ?? 0}`}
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
            krGradUniversity: p.krGradUniversity ?? "",
            krGradLevel: p.krGradLevel ?? "",
            krGradDate: p.krGradDate ?? "",
          }}
        />

        <GuardianSection candidateId={p.id} birthDate={p.birthDate} lang={lang} dict={dict} />

        <FormSection title={dict.video.title}>
          <p className="mb-4 text-sm text-slate-600">{dict.video.help}</p>
          {p.videoFile && (
            <div className="mb-4 space-y-2">
              <VideoPlayer candidateId={p.id} videoFile={p.videoFile} transcript={transcript} lang={lang} dict={dict} version={p.videoUploadedAt?.getTime() ?? 0} preload="metadata" />
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>
                  {p.videoUploadedAt ? date(p.videoUploadedAt, lang) : ""} · {Math.round((p.videoSize ?? 0) / 1024 / 102.4) / 10} MB · {dict.video.visibility}
                </span>
                <form action={removeVideo}>
                  <button className="font-medium text-red-600 hover:underline">{t.remove}</button>
                </form>
              </div>
            </div>
          )}
          <VideoUpload dict={dict} hasVideo={!!p.videoFile} />
        </FormSection>

        <div id="documents" className="scroll-mt-24">
          <FormSection title={dict.docs.title}>
            <p className="mb-4 text-sm text-slate-600">{dict.docs.help}</p>
            <div className="mb-5">
              <DocumentList docs={docs} dict={dict} lang={lang} owner />
            </div>
            <DocumentUpload
              dict={dict}
              scores={p.languageScores.filter((s) => s.test !== INTERNAL_TEST).map((s) => ({ id: s.id, label: `${dict.enums.langTest[s.test as keyof typeof dict.enums.langTest] ?? s.test} ${s.level ?? s.score} · ${date(s.takenAt, lang)}` }))}
            />
          </FormSection>
        </div>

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
                    {s.verified === "VERIFIED" ? <Pill tone="emerald">{dict.docs.verifiedBadge}</Pill> : s.verified === "REJECTED" ? <Pill tone="red">{dict.docs.status.REJECTED}</Pill> : <Pill>{s.test === INTERNAL_TEST ? dict.levelTest.reference : t.unverified}</Pill>}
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
          <p className="mt-5 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
            {dict.levelTest.profileHint}{" "}
            <Link href={`/${lang}/level-test`} className="font-semibold text-brand-700 hover:underline">
              {dict.levelTest.title}
            </Link>
          </p>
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
