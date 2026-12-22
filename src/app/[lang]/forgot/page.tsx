import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { AuthLayout } from "@/components/AuthLayout";
import { ForgotForm } from "@/components/AccountForms";

export default async function ForgotPage({ params }: PageProps<"/[lang]/forgot">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <AuthLayout dict={dict} title={dict.account.forgotTitle}>
      <ForgotForm lang={lang} dict={dict} />
    </AuthLayout>
  );
}
