import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth/org";
import { profileInclude } from "@/lib/candidate";
import { CONTACT_APP, CONTACT_ENG } from "@/lib/domain/workflow";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { CvDocument } from "@/components/CvDocument";
import { PageSkeleton } from "@/components/PageHeader";
import { PrintButton } from "@/components/PrintButton";

// 기관이 보는 지원자·상담 학생의 이력서. 연락처는 지원자 관리 화면과 같은 단계부터
export default function ApplicantCvPage({ params }: PageProps<"/[lang]/org/applications/[id]/cv">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 print:max-w-none print:p-0">
      <Suspense fallback={<PageSkeleton />}>
        <Cv params={params} />
      </Suspense>
    </div>
  );
}

const include = { candidate: { include: { ...profileInclude, user: { select: { name: true, email: true } } } } } as const;

async function Cv({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang, id } = await params;
  if (!isLocale(lang)) notFound();
  const { user, org } = await requireOrg(lang);
  const dict = await getDictionary(lang);
  const app = await db.application.findFirst({ where: { id, orgId: org.id, status: { not: "PENDING_STUDENT" } }, include });
  const eng = app ? null : await db.agencyEngagement.findFirst({ where: { id, agencyOrgId: org.id }, include });
  const row = app ?? eng;
  if (!row) notFound();
  await db.auditLog.create({ data: { actorId: user.id, action: "CV_VIEWED", target: `CandidateProfile:${row.candidate.id}` } });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-4 print:hidden">
        <PrintButton label={dict.cvDoc.print} />
        <Link href={`/${lang}/org/applications`} className="text-sm font-medium text-brand-700 hover:underline">
          {dict.common.back}
        </Link>
      </div>
      <CvDocument p={row.candidate} person={row.candidate.user} showContact={(app ? CONTACT_APP : CONTACT_ENG).includes(row.status)} lang={lang} dict={dict} />
    </div>
  );
}
