import { deleteOrgDocument, reviewOrgDocument } from "@/app/actions/orgDocs";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { date } from "@/lib/format";
import { Pill } from "./Pill";

type Doc = { id: string; kind: string; title: string; size: number; status: string; reviewNote: string | null; createdAt: Date };

/** 기관 인증 서류 목록. mode: 대표(삭제 가능)·구성원(보기만)·운영자(검증·반려) */
export function OrgDocList({ docs, dict, lang, mode }: { docs: Doc[]; dict: Dictionary; lang: Locale; mode: "OWNER" | "MEMBER" | "ADMIN" }) {
  const t = dict.orgDocs;
  if (docs.length === 0) return <p className="text-sm text-slate-500">{dict.docs.empty}</p>;
  return (
    <ul className="divide-y rounded-xl border text-sm">
      {docs.map((d) => (
        <li key={d.id} className="space-y-1.5 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <Pill>{t.kinds[d.kind as keyof typeof t.kinds] ?? d.kind}</Pill>
              <a href={`/api/org-documents/${d.id}`} target="_blank" rel="noopener noreferrer" className="font-medium break-all text-brand-700 hover:underline">
                {d.title}
              </a>
              <Pill tone={d.status === "VERIFIED" ? "emerald" : d.status === "REJECTED" ? "red" : "amber"}>{dict.docs.status[d.status as keyof typeof dict.docs.status]}</Pill>
            </span>
            {mode === "OWNER" && d.status !== "VERIFIED" && (
              <form action={deleteOrgDocument}>
                <input type="hidden" name="id" value={d.id} />
                <button className="text-xs font-medium text-red-600 hover:underline">{dict.profile.remove}</button>
              </form>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {date(d.createdAt, lang)} · {Math.max(1, Math.round(d.size / 1024))} KB
          </p>
          {d.status === "REJECTED" && d.reviewNote && <p className="text-xs text-red-700">{d.reviewNote}</p>}
          {mode === "ADMIN" && d.status === "PENDING" && (
            <div className="flex flex-wrap gap-2">
              <form action={reviewOrgDocument}>
                <input type="hidden" name="id" value={d.id} />
                <input type="hidden" name="decision" value="VERIFIED" />
                <button className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700">{dict.docsAdmin.verify}</button>
              </form>
              <form action={reviewOrgDocument} className="flex gap-2">
                <input type="hidden" name="id" value={d.id} />
                <input type="hidden" name="decision" value="REJECTED" />
                <input name="note" required maxLength={500} placeholder={t.reasonPh} aria-label={t.reasonPh} className="h-8 rounded-lg border px-2 text-xs" />
                <button className="h-8 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-600 hover:bg-red-50">{dict.docsAdmin.reject}</button>
              </form>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
