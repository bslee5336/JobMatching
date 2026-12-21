import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireOrg } from "@/lib/auth/org";
import { oppKindOf } from "@/lib/org-opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { PostingAssistant } from "@/components/PostingAssistant";
import { aiConfigured } from "@/lib/ai/claude";
import { aiToolsAllowed } from "@/lib/billing";
import { PlanNotice } from "@/components/PlanNotice";

export default async function NewOpportunityPage({ params }: PageProps<"/[lang]/org/opportunities/new">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <NewOpportunity lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function NewOpportunity({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { org } = await requireOrg(lang);
  const kind = oppKindOf(org.type);
  if (!kind) return <EmptyState>{dict.orgOpp.unsupported}</EmptyState>;
  return (
    <>
      <PageHeader title={dict.orgOpp.newTitle[kind]} subtitle={org.nameKo} />
      {aiConfigured() && org.verifyStatus === "VERIFIED" && !aiToolsAllowed(org) && (
        <div className="mb-5">
          <PlanNotice lang={lang} dict={dict} text={dict.billing.aiLocked} />
        </div>
      )}
      <PostingAssistant kind={kind} lang={lang} dict={dict} values={org.type === "COMPANY" ? { workCountry: org.country } : {}} aiEnabled={aiConfigured() && org.verifyStatus === "VERIFIED" && aiToolsAllowed(org)} />
    </>
  );
}
