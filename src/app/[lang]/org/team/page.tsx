import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { orgRole, requireOrg } from "@/lib/auth/org";
import { removeMember, revokeInvite } from "@/app/actions/team";
import { canRemoveMember, MAX_MEMBERS } from "@/lib/domain/trust";
import { mailConfigured } from "@/lib/notify/mail";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { date, fill } from "@/lib/format";
import { PageHeader, PageSkeleton } from "@/components/PageHeader";
import { TransferForm } from "@/components/OrgProfileForms";
import { InviteForm } from "@/components/TeamForms";
import { Alert } from "@/components/form";
import { Pill } from "@/components/Pill";
import { Card } from "@/components/ui";

// SA-07: 기관 구성원(상담사) 관리
export default async function TeamPage({ params }: PageProps<"/[lang]/org/team">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.team.title} subtitle={dict.team.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Team lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Team({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { user, org } = await requireOrg(lang);
  const t = dict.team;
  const role = await orgRole(user.id, org.id);
  const now = new Date();
  const [members, invites, load] = await Promise.all([
    db.orgMember.findMany({ where: { orgId: org.id }, include: { user: { select: { name: true, email: true } } }, orderBy: { createdAt: "asc" } }),
    role === "OWNER" ? db.orgInvite.findMany({ where: { orgId: org.id, acceptedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" } }) : Promise.resolve([]),
    // 상담사별 맡은 진행 중 상담 수 (유학원)
    db.agencyEngagement.groupBy({ by: ["counselorId"], where: { agencyOrgId: org.id, status: { in: ["ACCEPTED", "CONSULTING", "CONTRACTED", "IN_PROGRESS"] } }, _count: { _all: true } }),
  ]);
  const loadOf = new Map(load.map((l) => [l.counselorId ?? "", l._count._all]));
  const isAgency = org.type === "STUDY_AGENCY";

  return (
    <div className="space-y-6">
      <Card className="divide-y">
        {members.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <div>
              <p className="font-semibold">
                {m.user.name} {m.userId === user.id && <span className="text-xs font-normal text-slate-400">({t.you})</span>}
              </p>
              <p className="text-xs text-slate-500">{m.user.email}</p>
            </div>
            <div className="flex items-center gap-3">
              {isAgency && <span className="text-xs text-slate-500">{fill(t.load, { n: loadOf.get(m.userId) ?? 0 })}</span>}
              <Pill tone={m.role === "OWNER" ? "brand" : "slate"}>{t.roles[m.role]}</Pill>
              {role === "OWNER" && canRemoveMember({ role: "OWNER", userId: user.id }, m) && (
                <form action={removeMember}>
                  <input type="hidden" name="id" value={m.id} />
                  <button className="text-xs text-red-600 hover:underline">{t.remove}</button>
                </form>
              )}
            </div>
          </div>
        ))}
      </Card>
      {isAgency && (loadOf.get("") ?? 0) > 0 && <Alert tone="info">{fill(t.unassigned, { n: loadOf.get("") ?? 0 })}</Alert>}

      {role === "OWNER" ? (
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">{t.inviteTitle}</h2>
          <p className="text-sm text-slate-600">
            {fill(t.inviteHelp, { max: MAX_MEMBERS })} {!mailConfigured() && t.noMail}
          </p>
          <InviteForm dict={dict} />
          {invites.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{t.pending}</h3>
              {invites.map((i) => (
                <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <span>
                    {i.name} · {i.email} <span className="text-xs text-slate-400">({fill(t.expires, { date: date(i.expiresAt, lang) })})</span>
                  </span>
                  <form action={revokeInvite}>
                    <input type="hidden" name="id" value={i.id} />
                    <button className="text-xs text-red-600 hover:underline">{t.revoke}</button>
                  </form>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : (
        <p className="text-sm text-slate-500">{t.ownerOnly}</p>
      )}
      {role === "OWNER" && members.length > 1 && (
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">{dict.orgProfile.transferTitle}</h2>
          <p className="text-sm text-slate-600">{dict.orgProfile.transferHelp}</p>
          <TransferForm dict={dict} members={members.filter((m) => m.role === "MEMBER").map((m) => ({ id: m.id, name: `${m.user.name} (${m.user.email})` }))} />
        </Card>
      )}
    </div>
  );
}
