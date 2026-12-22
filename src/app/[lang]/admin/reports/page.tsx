import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guards";
import { handleReport, liftSanction } from "@/app/actions/reports";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { dateTime } from "@/lib/format";
import { OPP_SLUG, type OppTypeCode } from "@/lib/domain/catalog";
import { actionsFor } from "@/lib/domain/moderation";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill } from "@/components/Pill";
import { Select } from "@/components/form";
import { Card, btn, inputCls } from "@/components/ui";

// AD-05 신고 처리: 대상별로 묶어 보여 주고, 조치(경고·게시물 내리기·기관 정지·사용자 정지)와 사유를 남긴다.
// 아래에 지금 정지된 기관·사용자 목록과 정지 풀기.
export default async function AdminReportsPage({ params }: PageProps<"/[lang]/admin/reports">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.reportsAdmin.title} subtitle={dict.reportsAdmin.subtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Reports lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

const OPP_TYPES = ["JOB", "AGENCY_SERVICE", "UNIV_PROGRAM"];

async function Reports({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await requireAdmin(lang);
  const t = dict.reportsAdmin;
  const r = dict.report;
  const [open, done, suspendedOrgs, suspendedUsers] = await Promise.all([
    db.report.findMany({ where: { status: "OPEN" }, orderBy: { createdAt: "asc" }, take: 300, include: { reporter: { select: { name: true } } } }),
    db.report.findMany({ where: { status: { not: "OPEN" } }, orderBy: { handledAt: "desc" }, take: 20 }),
    db.organization.findMany({ where: { verifyStatus: "SUSPENDED" }, select: { id: true, nameKo: true, suspendReason: true, reviewedAt: true } }),
    db.user.findMany({ where: { status: "SUSPENDED" }, select: { id: true, name: true, email: true } }),
  ]);
  // 대상별로 묶기
  const groups = new Map<string, typeof open>();
  for (const x of open) groups.set(`${x.targetType}:${x.targetId}`, [...(groups.get(`${x.targetType}:${x.targetId}`) ?? []), x]);
  const orgIds = [...new Set([...open, ...done].map((x) => x.orgId).filter(Boolean))] as string[];
  const userIds = [...new Set(open.map((x) => x.userId).filter(Boolean))] as string[];
  const [orgs, users] = await Promise.all([
    db.organization.findMany({ where: { id: { in: orgIds } }, select: { id: true, nameKo: true, verifyStatus: true } }),
    db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, status: true } }),
  ]);
  const orgMap = new Map(orgs.map((o) => [o.id, o]));
  // 후기 신고: 후기 내용과 유학원
  const reviewIds = open.filter((x) => x.targetType === "REVIEW").map((x) => x.targetId);
  const reviewMap = new Map(
    (await db.agencyReview.findMany({ where: { id: { in: reviewIds } }, include: { agency: { select: { nameKo: true } } } })).map((rv) => [rv.id, rv]),
  );
  const userMap = new Map(users.map((u) => [u.id, u]));
  const reasons = r.reasons as Record<string, string>;
  const actions = t.actions as Record<string, string>;

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
          {t.open} ({groups.size})
        </h2>
        {groups.size === 0 && <EmptyState>{t.empty}</EmptyState>}
        {[...groups.values()].map((list) => {
          const first = list[0];
          const org = first.orgId ? orgMap.get(first.orgId) : null;
          const user = first.userId ? userMap.get(first.userId) : null;
          const isOpp = OPP_TYPES.includes(first.targetType);
          return (
            <Card key={first.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone="red">{fillCount(t.count, list.length)}</Pill>
                <span className="text-xs text-slate-500">{t.targets[first.targetType as keyof typeof t.targets] ?? first.targetType}</span>
                {isOpp && (
                  <Link href={`/${lang}/opportunities/${OPP_SLUG[first.targetType as OppTypeCode]}/${first.targetId}`} className="text-xs text-brand-700 hover:underline">
                    {t.view}
                  </Link>
                )}
              </div>
              {first.targetType === "REVIEW" && reviewMap.get(first.targetId) && (
                <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-3 text-sm">
                  <p className="text-xs text-slate-500">
                    {reviewMap.get(first.targetId)!.agency.nameKo} · ★ {reviewMap.get(first.targetId)!.rating}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-slate-700">{reviewMap.get(first.targetId)!.comment ?? "—"}</p>
                </div>
              )}
              <p className="text-sm">
                {org && (
                  <>
                    {t.org}: <strong>{org.nameKo}</strong> <span className="text-xs text-slate-400">({dict.dashboard.status[org.verifyStatus]})</span>
                  </>
                )}
                {user && (
                  <>
                    {t.user}: <strong>{user.name}</strong>
                  </>
                )}
              </p>
              <ul className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-sm">
                {list.map((x) => (
                  <li key={x.id}>
                    <span className="font-medium">{reasons[x.reason] ?? x.reason}</span>
                    <span className="text-xs text-slate-400">
                      {" "}
                      · {x.reporter.name} · {dateTime(x.createdAt, lang)}
                    </span>
                    {x.detail && <p className="text-xs whitespace-pre-wrap text-slate-600">{x.detail}</p>}
                  </li>
                ))}
              </ul>
              <form action={handleReport} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={first.id} />
                <div className="w-48">
                  <Select name="action" options={actionsFor(first).map((a) => ({ value: a, label: actions[a] }))} defaultValue="NONE" />
                </div>
                <input name="note" maxLength={1000} placeholder={t.notePlaceholder} className={`${inputCls} h-10 min-w-56 flex-1`} />
                <button className={`${btn.base} ${btn.primary} h-10 px-4 text-sm`}>{t.apply}</button>
              </form>
            </Card>
          );
        })}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{t.suspended}</h2>
        {suspendedOrgs.length + suspendedUsers.length === 0 ? (
          <p className="text-sm text-slate-500">{t.noneSuspended}</p>
        ) : (
          <Card className="divide-y text-sm">
            {suspendedOrgs.map((o) => (
              <Lift key={o.id} kind="ORG" id={o.id} label={`${o.nameKo}`} note={o.suspendReason} button={t.lift} />
            ))}
            {suspendedUsers.map((u) => (
              <Lift key={u.id} kind="USER" id={u.id} label={`${u.name} · ${u.email}`} button={t.lift} />
            ))}
          </Card>
        )}
      </section>

      {done.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{t.done}</h2>
          <Card className="divide-y text-sm">
            {done.map((x) => (
              <div key={x.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                <Pill tone={x.status === "ACTIONED" ? "red" : "slate"}>{actions[x.action ?? "NONE"]}</Pill>
                <span>{reasons[x.reason]}</span>
                {x.orgId && <span className="text-xs text-slate-500">{orgMap.get(x.orgId)?.nameKo}</span>}
                {x.resolution && <span className="text-xs text-slate-500">— {x.resolution}</span>}
                <span className="ml-auto text-xs text-slate-400">{x.handledAt ? dateTime(x.handledAt, lang) : ""}</span>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}

const fillCount = (s: string, n: number) => s.replace("{n}", String(n));

function Lift({ kind, id, label, note, button }: { kind: "ORG" | "USER"; id: string; label: string; note?: string | null; button: string }) {
  return (
    <form action={liftSanction} className="flex flex-wrap items-center gap-3 px-4 py-3">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <Pill tone="red">{kind}</Pill>
      <span className="font-medium">{label}</span>
      {note && <span className="text-xs text-slate-500">— {note}</span>}
      <button className={`${btn.base} ${btn.secondary} ml-auto h-8 px-3 text-xs`}>{button}</button>
    </form>
  );
}
