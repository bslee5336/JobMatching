import { notFound } from "next/navigation";
import { TERMS } from "@/content/legal";
import { LegalView } from "@/components/LegalView";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export default async function TermsPage({ params }: PageProps<"/[lang]/terms">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return <LegalView doc={TERMS[lang]} dict={await getDictionary(lang)} />;
}
