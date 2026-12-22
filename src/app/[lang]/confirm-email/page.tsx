import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/tokens";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { AuthLayout } from "@/components/AuthLayout";
import { ConfirmEmailForm } from "@/components/EmailForms";
import { PageSkeleton } from "@/components/PageHeader";

export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false } };

export default async function ConfirmEmailPage({ params, searchParams }: PageProps<"/[lang]/confirm-email">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <AuthLayout dict={dict} title={dict.emailChange.confirmTitle}>
      <Suspense fallback={<PageSkeleton />}>
        <Confirm lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </AuthLayout>
  );
}

async function Confirm({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const token = typeof sp.t === "string" ? sp.t : "";
  const row = token.length >= 20 ? await db.emailChange.findUnique({ where: { tokenHash: hashToken(token) }, select: { newEmail: true, doneAt: true, expiresAt: true } }) : null;
  return <ConfirmEmailForm token={token} lang={lang} dict={dict} email={row && !row.doneAt && row.expiresAt > new Date() ? row.newEmail : null} />;
}
