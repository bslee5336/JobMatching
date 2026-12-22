import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { safePath } from "@/lib/domain/feedback";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { FeedbackForm } from "@/components/FeedbackForm";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Card } from "@/components/ui";

export const metadata: Metadata = { robots: { index: false } };

export default async function FeedbackPage({ params, searchParams }: PageProps<"/[lang]/feedback">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.feedback.title} subtitle={dict.feedback.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Body lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Body({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { from } = await searchParams;
  const user = await getCurrentUser();
  const mine = user ? await db.feedback.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20 }) : [];
  const t = dict.feedback;
  return (
    <div className="space-y-8">
      <Card className="p-6">
        <FeedbackForm lang={lang} from={(typeof from === "string" && safePath(from)) || ""} guest={!user} dict={dict} />
      </Card>
      {mine.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">{t.mine}</h2>
          {mine.map((f) => (
            <Card key={f.id} className="space-y-2 p-5 text-sm">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>{dateTime(f.createdAt, lang)}</span>
                <Pill tone={f.status === "DONE" ? "emerald" : "amber"}>{t.status[f.status as keyof typeof t.status]}</Pill>
              </div>
              <p className="break-words whitespace-pre-line">{f.message}</p>
              {f.reply && (
                <div className="rounded-xl bg-brand-50 px-4 py-3">
                  <p className="text-xs font-semibold text-brand-800">{t.reply}</p>
                  <p className="mt-1 break-words whitespace-pre-line">{f.reply}</p>
                </div>
              )}
            </Card>
          ))}
        </section>
      )}
    </div>
  );
}
