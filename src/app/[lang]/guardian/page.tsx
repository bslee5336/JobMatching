import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/tokens";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { ageOf, fill } from "@/lib/format";
import { PageSkeleton } from "@/components/PageHeader";
import { GuardianDecisionForm } from "@/components/GuardianForms";
import { Alert } from "@/components/form";
import { Card } from "@/components/ui";

// CA-10 보호자 확인 화면 (메일 링크, 로그인 없음)
export default function GuardianPage({ params, searchParams }: PageProps<"/[lang]/guardian">) {
  return (
    <div className="mx-auto max-w-xl px-4 py-12 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <Guardian params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Guardian({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const sp = await searchParams;
  return <View lang={lang} dict={dict} token={typeof sp.t === "string" ? sp.t : ""} />;
}

async function View({ dict, token }: { lang: Locale; dict: Dictionary; token: string }) {
  const t = dict.guardian;
  const g = token.length >= 20 ? await db.guardianConsent.findUnique({ where: { tokenHash: hashToken(token) }, include: { candidate: { select: { birthDate: true, user: { select: { name: true } } } } } }) : null;
  const valid = g && g.status === "PENDING" && g.expiresAt > new Date();
  return (
    <Card className="space-y-5 p-6">
      <h1 className="text-xl font-bold">{t.pageTitle}</h1>
      {valid ? (
        <>
          <p className="text-sm leading-relaxed text-slate-700">{fill(t.pageIntro, { guardian: g.guardianName, student: g.candidate.user.name, age: ageOf(g.candidate.birthDate) ?? "?" })}</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            {t.scope.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <GuardianDecisionForm token={token} dict={dict} />
          <p className="text-xs text-slate-500">{t.revokeNote}</p>
        </>
      ) : (
        <Alert tone="error">{t.invalidLink}</Alert>
      )}
    </Card>
  );
}
