import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { getCandidateProfile } from "@/lib/candidate";
import { studyPlanFor } from "@/lib/studyPath";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { StudyPlanView } from "@/components/StudyPlanView";
import { Alert } from "@/components/form";
import { btn } from "@/components/ui";

// AI-08 진학 경로 설계 (학생): 지금 바로 갈 수 있는 과정, 어학과정을 거쳐 갈 수 있는 과정, 지금은 어려운 과정
export default async function StudyPathPage({ params }: PageProps<"/[lang]/study-path">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.studyPath.title} subtitle={dict.studyPath.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Plan lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Plan({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await requireUser(lang);
  const t = dict.studyPath;
  const profile = user.role === "CANDIDATE" ? await getCandidateProfile(user.id) : null;
  if (!profile) return <Alert tone="info">{t.candidateOnly}</Alert>;
  const { facts, plan } = await studyPlanFor(profile, user.locale, lang);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white px-5 py-4 text-sm">
        <span>
          {fill(t.basis, {
            edu: facts.highestEdu ? dict.enums.edu[facts.highestEdu as keyof typeof dict.enums.edu] : "—",
            topik: facts.topikLevel ?? 0,
          })}
        </span>
        <Link href={`/${lang}/profile`} className={`${btn.base} ${btn.secondary} h-8 px-3 text-xs`}>
          {t.updateProfile}
        </Link>
      </div>
      <StudyPlanView plan={plan} lang={lang} dict={dict} />
    </div>
  );
}
