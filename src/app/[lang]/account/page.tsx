import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/guards";
import { currentSessionId } from "@/lib/auth/session";
import { orgLeaveBlock } from "@/lib/account";
import { endSessions, setSearchable } from "@/app/actions/account";
import { cancelEmailChange } from "@/app/actions/email";
import { EmailForm } from "@/components/EmailForms";
import QRCode from "qrcode";
import { openSecret } from "@/lib/auth/twoFactor";
import { otpauthUri } from "@/lib/domain/totp";
import { TwoFactorPanel } from "@/components/TwoFactorForms";
import { deviceName } from "@/lib/domain/account";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, fill } from "@/lib/format";
import { DeleteAccountForm, PasswordForm } from "@/components/AccountForms";
import { Alert, FormSection } from "@/components/form";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { btn } from "@/components/ui";

export default async function AccountPage({ params, searchParams }: PageProps<"/[lang]/account">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.account.title} subtitle={dict.account.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Account lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Account({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser(lang);
  const t = dict.account;
  const sid = await currentSessionId();
  const mustSetup = (await searchParams).setup === "2fa";
  const [sessions, profile, block, change, tf, left] = await Promise.all([
    db.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, take: 30 }),
    user.role === "CANDIDATE" ? db.candidateProfile.findUnique({ where: { userId: user.id }, select: { searchable: true } }) : null,
    user.role === "ORG_MEMBER" ? orgLeaveBlock(user.id) : null,
    db.emailChange.findFirst({ where: { userId: user.id, doneAt: null, expiresAt: { gt: new Date() } } }),
    db.user.findUniqueOrThrow({ where: { id: user.id }, select: { totpSecret: true, totpEnabledAt: true } }),
    db.recoveryCode.count({ where: { userId: user.id, usedAt: null } }),
  ]);
  const secret = tf.totpSecret && !tf.totpEnabledAt ? openSecret(tf.totpSecret) : null;
  const setup = secret ? { secret, qr: await QRCode.toDataURL(otpauthUri(secret, user.email), { margin: 1, width: 360 }) } : null;
  const others = sessions.filter((s) => s.id !== sid).length;
  return (
    <div className="space-y-5">
      <FormSection title={t.password}>
        <p className="mb-4 text-sm text-slate-600">{fill(t.signedInAs, { email: user.email })}</p>
        <PasswordForm dict={dict} />
      </FormSection>

      <FormSection title={dict.twoFactor.title} aside={<Pill tone={tf.totpEnabledAt ? "emerald" : "slate"}>{tf.totpEnabledAt ? t.on : t.off}</Pill>}>
        <p className="mb-4 text-sm leading-relaxed text-slate-600">{dict.twoFactor.help}</p>
        {mustSetup && user.role === "ADMIN" && !tf.totpEnabledAt && (
          <div className="mb-4">
            <Alert tone="info">{dict.twoFactor.adminMust}</Alert>
          </div>
        )}
        <TwoFactorPanel enabled={!!tf.totpEnabledAt} setup={setup} left={left} dict={dict} />
      </FormSection>

      <FormSection title={dict.emailChange.title}>
        <p className="mb-4 text-sm text-slate-600">{dict.emailChange.help}</p>
        {change && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span className="break-all">{fill(change.via === "MAIL" ? dict.emailChange.waitingMail : dict.emailChange.waitingAdmin, { email: change.newEmail })}</span>
            <form action={cancelEmailChange}>
              <button className="text-xs font-medium text-red-600 hover:underline">{dict.emailChange.cancel}</button>
            </form>
          </div>
        )}
        {/* 요청이 생기거나 취소되면 폼을 새로 그려 지난 안내 문구가 남지 않게 한다 */}
        <EmailForm key={change?.id ?? "none"} dict={dict} />
      </FormSection>

      <FormSection title={t.devices}>
        <ul className="divide-y rounded-xl border text-sm">
          {sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span>
                <span className="font-medium">{deviceName(s.userAgent) ?? t.unknownDevice}</span>
                <span className="ml-2 text-xs text-slate-500">{fill(t.signedInOn, { date: date(s.createdAt, lang) })}</span>
              </span>
              {s.id === sid ? (
                <Pill tone="emerald">{t.thisDevice}</Pill>
              ) : (
                <form action={endSessions}>
                  <input type="hidden" name="id" value={s.id.slice(0, 16)} />
                  <button className="text-xs font-medium text-red-600 hover:underline">{t.endSession}</button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {others > 0 && (
          <form action={endSessions} className="mt-4">
            <button className={`${btn.base} ${btn.secondary} ${btn.md}`}>{t.endOthers}</button>
          </form>
        )}
      </FormSection>

      {profile && (
        <FormSection title={t.visibility} aside={<Pill tone={profile.searchable ? "emerald" : "slate"}>{profile.searchable ? t.on : t.off}</Pill>}>
          <p className="mb-4 text-sm leading-relaxed text-slate-600">{t.visibilityHelp}</p>
          <form action={setSearchable}>
            <input type="hidden" name="on" value={profile.searchable ? "0" : "1"} />
            <button className={`${btn.base} ${btn.secondary} ${btn.md}`}>{profile.searchable ? t.turnOff : t.turnOn}</button>
          </form>
        </FormSection>
      )}

      <FormSection title={t.export}>
        <p className="mb-4 text-sm leading-relaxed text-slate-600">{t.exportHelp}</p>
        <a href="/api/account/export" download className={`${btn.base} ${btn.secondary} ${btn.md}`}>
          {t.exportButton}
        </a>
      </FormSection>

      {user.role !== "ADMIN" && (
        <FormSection title={t.delete}>
          <p className="mb-4 text-sm leading-relaxed text-slate-600">{user.role === "CANDIDATE" ? t.deleteHelpCandidate : t.deleteHelpOrg}</p>
          {block ? <Alert tone="info">{t.errors[block]}</Alert> : <DeleteAccountForm lang={lang} dict={dict} />}
        </FormSection>
      )}
    </div>
  );
}
