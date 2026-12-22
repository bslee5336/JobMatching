import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/tokens";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { AuthLayout } from "@/components/AuthLayout";
import { ResetForm } from "@/components/AccountForms";
import { PageSkeleton } from "@/components/PageHeader";

// 주소에 일회용 토큰이 있으므로 다른 사이트로 주소를 넘기지 않는다
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false } };

export default async function ResetPage({ params, searchParams }: PageProps<"/[lang]/reset">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <AuthLayout dict={dict} title={dict.account.resetTitle}>
      <Suspense fallback={<PageSkeleton />}>
        <Reset lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </AuthLayout>
  );
}

async function Reset({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const token = typeof sp.t === "string" ? sp.t : "";
  const row = token.length >= 20 ? await db.passwordReset.findUnique({ where: { tokenHash: hashToken(token) }, select: { usedAt: true, expiresAt: true } }) : null;
  return <ResetForm lang={lang} dict={dict} token={token} valid={!!row && !row.usedAt && row.expiresAt > new Date()} />;
}
