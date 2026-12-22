import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { AuthLayout } from "@/components/AuthLayout";
import { btn } from "@/components/ui";

export default async function GoodbyePage({ params }: PageProps<"/[lang]/goodbye">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <AuthLayout dict={dict} title={dict.account.goodbyeTitle}>
      <p className="text-sm leading-relaxed text-slate-600">{dict.account.goodbye}</p>
      <Link href={`/${lang}`} className={`${btn.base} ${btn.secondary} ${btn.lg} mt-6 w-full`}>
        {dict.account.home}
      </Link>
    </AuthLayout>
  );
}
