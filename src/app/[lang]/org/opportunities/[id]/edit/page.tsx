import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireOrg } from "@/lib/auth/org";
import { getOrgOpportunityValues, oppKindOf } from "@/lib/org-opportunities";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { OpportunityForm } from "@/components/OpportunityForm";

export default function EditOpportunityPage({ params }: PageProps<"/[lang]/org/opportunities/[id]/edit">) {
  // [id]는 요청 시점에만 알 수 있으므로 params는 Suspense 안에서 읽는다
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <EditOpportunity params={params} />
      </Suspense>
    </div>
  );
}

async function EditOpportunity({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang, id } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const { org } = await requireOrg(lang);
  const kind = oppKindOf(org.type);
  if (!kind) notFound();
  // 다른 기관의 항목이면 찾을 수 없음으로 처리
  const values = await getOrgOpportunityValues(org.id, kind, id);
  if (!values) notFound();
  return (
    <>
      <PageHeader title={dict.orgOpp.editTitle[kind]} subtitle={org.nameKo} />
      <OpportunityForm kind={kind} lang={lang} dict={dict} id={id} values={values} />
    </>
  );
}
