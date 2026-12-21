import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { ClaimForm } from "@/components/LaborForms";
import { AuthLayout } from "@/components/AuthLayout";

// 송출기관이 대리 등록한 근로자가 메일로 받은 코드로 계정을 연다 (LA-02 본인 동의).
// 링크에 이메일을 넣지 않는다 (주소가 로그에 남지 않도록) — 본인이 직접 입력.
export default async function ClaimPage({ params }: PageProps<"/[lang]/claim">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <AuthLayout dict={dict} title={dict.labor.claimTitle}>
      <p className="-mt-4 mb-6 text-sm leading-relaxed text-slate-600">{dict.labor.claimHelp}</p>
      <ClaimForm lang={lang} email="" dict={dict} />
    </AuthLayout>
  );
}
