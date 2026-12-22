import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { AuthLayout } from "@/components/AuthLayout";
import { VerifyLoginForm } from "@/components/TwoFactorForms";

export default async function VerifyLoginPage({ params }: PageProps<"/[lang]/login/verify">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <AuthLayout dict={dict} title={dict.twoFactor.verifyTitle}>
      <VerifyLoginForm lang={lang} dict={dict} />
    </AuthLayout>
  );
}
