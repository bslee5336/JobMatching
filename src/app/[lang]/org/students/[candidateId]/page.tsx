import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth/org";
import { getCandidateProfile } from "@/lib/candidate";
import { delegableEngagementWhere } from "@/lib/linkage";
import { studyPlanFor } from "@/lib/studyPath";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { StudyPlanView } from "@/components/StudyPlanView";

// AI-08 진학 경로 (유학원 상담사): 상담 중인 학생에 한해 같은 경로를 본다
export default function StudentPathPage({ params }: PageProps<"/[lang]/org/students/[candidateId]">) {
  // [candidateId]는 요청 시점에만 알 수 있으므로 params는 Suspense 안에서 읽는다
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <Plan params={params} />
      </Suspense>
    </div>
  );
}

async function Plan({ params }: { params: Promise<{ lang: string; candidateId: string }> }) {
  const { lang, candidateId } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const { org } = await requireOrg(lang);
  if (org.type !== "STUDY_AGENCY" || org.verifyStatus !== "VERIFIED") notFound();
  const eng = await db.agencyEngagement.findFirst({ where: { ...delegableEngagementWhere(org.id), candidateId }, include: { candidate: { select: { userId: true, user: { select: { name: true, locale: true } } } } } });
  if (!eng) notFound();
  const profile = await getCandidateProfile(eng.candidate.userId);
  if (!profile) notFound();
  const { facts, plan } = await studyPlanFor(profile, eng.candidate.user.locale, lang);
  const t = dict.studyPath;
  return (
    <div>
      <Link href={`/${lang}/org/students`} className="text-sm text-slate-500 hover:text-slate-800">
        ← {dict.students.title}
      </Link>
      <div className="mt-4" />
      <PageHeader
        title={fill(t.forStudent, { name: eng.candidate.user.name })}
        subtitle={fill(t.basis, { edu: facts.highestEdu ? dict.enums.edu[facts.highestEdu as keyof typeof dict.enums.edu] : "—", topik: facts.topikLevel ?? 0 })}
      />
      <StudyPlanView plan={plan} lang={lang} dict={dict} />
    </div>
  );
}
