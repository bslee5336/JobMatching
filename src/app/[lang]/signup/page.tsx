import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { SignupForm } from "@/components/AuthForms";
import { AuthLayout } from "@/components/AuthLayout";

export default async function SignupPage({ params }: PageProps<"/[lang]/signup">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <AuthLayout dict={dict} title={dict.auth.signupTitle} wide>
      <SignupForm lang={lang} dict={dict} />
    </AuthLayout>
  );
}
