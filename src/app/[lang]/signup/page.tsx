import type { Metadata } from "next";
import { pageMeta } from "@/lib/site";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { leadByToken, orgTypeOfLead } from "@/lib/leads/public";
import { newTicket } from "@/lib/auth/signupGuard";
import { SignupForm } from "@/components/AuthForms";
import { AuthLayout } from "@/components/AuthLayout";
import { PageSkeleton } from "@/components/PageHeader";

export async function generateMetadata({ params }: PageProps<"/[lang]/signup">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return pageMeta(lang, "/signup", dict.auth.signupTitle, dict.home.heroBody);
}

export default async function SignupPage({ params, searchParams }: PageProps<"/[lang]/signup">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <AuthLayout dict={dict} title={dict.auth.signupTitle} wide>
      <Suspense fallback={<PageSkeleton />}>
        <Form lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </AuthLayout>
  );
}

/** ?lead= : 운영자가 보낸 등록 요청 링크 → 공개 데이터로 기관 정보를 미리 채운다 */
async function Form({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { lead: token } = await searchParams;
  const lead = typeof token === "string" ? await leadByToken(token) : null;
  const prefill =
    lead && typeof token === "string"
      ? {
          token,
          role: orgTypeOfLead(lead.kind),
          orgNameKo: (lead.kind === "JOB" ? lead.orgName : lead.title) ?? "",
          orgNameLocal: lead.nameEn ?? "",
          country: lead.country === "VN" ? ("VN" as const) : ("KR" as const),
          region: lead.region ?? "",
          bizRegNo: lead.bizRegNo ?? "",
        }
      : undefined;
  await connection(); // 표는 요청마다 새로 만든다 (미리 만들어 두면 안 된다)
  return <SignupForm lang={lang} dict={dict} ticket={newTicket()} prefill={prefill} />;
}
