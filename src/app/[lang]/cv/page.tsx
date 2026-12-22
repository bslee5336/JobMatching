import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireCandidate } from "@/lib/auth/org";
import { getCandidateProfile } from "@/lib/candidate";
import { isLocale, localeLabels, locales, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { CvDocument } from "@/components/CvDocument";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { PrintButton } from "@/components/PrintButton";
import { btn } from "@/components/ui";

export default async function CvPage({ params, searchParams }: PageProps<"/[lang]/cv">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 print:max-w-none print:p-0">
      <div className="print:hidden">
        <PageHeader title={dict.cvDoc.title} subtitle={dict.cvDoc.subtitle} />
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <Cv lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Cv({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireCandidate(lang);
  const p = await getCandidateProfile(user.id);
  if (!p) notFound();
  const contact = (await searchParams).contact !== "0";
  const t = dict.cvDoc;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <PrintButton label={t.print} />
        {locales
          .filter((l) => l !== lang)
          .map((l) => (
            <Link key={l} href={`/${l}/cv${contact ? "" : "?contact=0"}`} className={`${btn.base} ${btn.secondary} ${btn.md}`}>
              {localeLabels[l]}
            </Link>
          ))}
        <Link href={`/${lang}/cv${contact ? "?contact=0" : ""}`} className="text-sm font-medium text-brand-700 hover:underline">
          {contact ? t.hideContact : t.showContact}
        </Link>
        <Link href={`/${lang}/profile`} className="text-sm font-medium text-brand-700 hover:underline">
          {dict.cv.editProfile}
        </Link>
      </div>
      <CvDocument p={p} person={user} showContact={contact} lang={lang} dict={dict} />
    </div>
  );
}
