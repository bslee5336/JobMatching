import { notFound } from "next/navigation";
import { PRIVACY } from "@/content/legal";
import { LegalView } from "@/components/LegalView";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export default async function PrivacyPage({ params }: PageProps<"/[lang]/privacy">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return <LegalView doc={PRIVACY[lang]} dict={await getDictionary(lang)} />;
}
