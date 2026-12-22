import { agencyTrust } from "@/lib/agencyTrust";
import { rate } from "@/lib/domain/trust";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { date, fill } from "@/lib/format";
import { getCurrentUser } from "@/lib/auth/session";
import { ReportButton } from "./ReportButton";
import { Card, Icon } from "./ui";

export function Stars({ n, className = "size-4" }: { n: number; className?: string }) {
  return (
    <span className="inline-flex text-amber-500" aria-label={`${n}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon key={i} name="star" className={`${className} ${i <= Math.round(n) ? "fill-current" : "text-slate-300"}`} />
      ))}
    </span>
  );
}

/** 유학원 서비스 상세: 플랫폼 기록 기준 실적 + 학생 후기 (SA-08) */
export async function AgencyTrust({ agencyOrgId, lang, dict }: { agencyOrgId: string; lang: Locale; dict: Dictionary }) {
  const t = dict.trust;
  const { record: r, rating, recent } = await agencyTrust(agencyOrgId);
  const user = await getCurrentUser();
  const admitRate = rate(r.admitted, r.proxyApplications);
  const stats = [
    { label: t.students, value: r.students },
    { label: t.completedConsults, value: r.completedConsults },
    { label: t.proxyApplications, value: r.proxyApplications },
    { label: t.admitted, value: r.admitted, extra: admitRate !== null ? `${admitRate}%` : null },
    { label: t.enrolled, value: r.enrolled },
  ];
  return (
    <Card className="space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t.title}</h2>
        {rating.avg !== null && (
          <span className="flex items-center gap-2 text-sm">
            <Stars n={rating.avg} />
            <strong>{rating.avg}</strong>
            <span className="text-slate-500">({fill(t.reviewCount, { n: rating.count })})</span>
          </span>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">{s.label}</dt>
            <dd className="mt-1 text-xl font-bold text-slate-900">
              {s.value}
              {s.extra && <span className="ml-1 text-xs font-medium text-emerald-700">{s.extra}</span>}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-slate-500">{t.basis}</p>
      {recent.length > 0 ? (
        <ul className="space-y-3">
          {recent.map((rv) => (
            <li key={rv.id} className="space-y-1 rounded-xl border border-slate-100 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Stars n={rv.rating} className="size-3.5" />
                <span className="text-xs text-slate-500">
                  {rv.author} · {date(rv.createdAt, lang)} · {t.verifiedStudent}
                </span>
              </div>
              {rv.comment && <p className="whitespace-pre-line text-slate-700">{rv.comment}</p>}
              {user && user.role !== "ADMIN" && <ReportButton targetType="REVIEW" targetId={rv.id} dict={dict} />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">{t.noReviews}</p>
      )}
    </Card>
  );
}
