import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { LoginForm } from "@/components/AuthForms";
import { AuthLayout } from "@/components/AuthLayout";

export default async function LoginPage({ params }: PageProps<"/[lang]/login">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <AuthLayout dict={dict} title={dict.auth.loginTitle}>
      <LoginForm lang={lang} dict={dict} />
    </AuthLayout>
  );
}
