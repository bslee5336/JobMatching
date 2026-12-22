import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/tokens";
import { orgName } from "@/lib/opportunities";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { PageSkeleton } from "@/components/PageHeader";
import { JoinForm } from "@/components/TeamForms";
import { Alert } from "@/components/form";
import { Card } from "@/components/ui";

// 기관 초대 링크로 계정 만들기 (SA-07)
export default function JoinPage({ params, searchParams }: PageProps<"/[lang]/join">) {
  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <Join params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Join({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const sp = await searchParams;
  const token = typeof sp.t === "string" ? sp.t : "";
  return <JoinView lang={lang} dict={dict} token={token} />;
}

async function JoinView({ lang, dict, token }: { lang: Locale; dict: Dictionary; token: string }) {
  const t = dict.team;
  const inv = token.length >= 20 ? await db.orgInvite.findUnique({ where: { tokenHash: hashToken(token) }, include: { org: { select: { nameKo: true, nameVi: true, nameEn: true } } } }) : null;
  const valid = inv && !inv.acceptedAt && inv.expiresAt > new Date();
  return (
    <Card className="space-y-5 p-6">
      <h1 className="text-xl font-bold">{t.joinTitle}</h1>
      {valid ? (
        <>
          <p className="text-sm text-slate-600">{fill(t.joinIntro, { name: inv.name, org: orgName(inv.org, lang), email: inv.email })}</p>
          <JoinForm token={token} lang={lang} dict={dict} />
        </>
      ) : (
        <Alert tone="error">{t.joinInvalid}</Alert>
      )}
    </Card>
  );
}
