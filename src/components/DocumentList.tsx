import { deleteDocument, setDocumentShare } from "@/app/actions/documents";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { date } from "@/lib/format";
import { Pill } from "./Pill";

export type DocRow = { id: string; kind: string; title: string; size: number; status: string; shareWithOrgs: boolean; reviewNote: string | null; createdAt: Date };

const tone = (s: string) => (s === "VERIFIED" ? "emerald" : s === "REJECTED" ? "red" : "slate") as "emerald" | "red" | "slate";

/** 서류 목록. owner면 공유 전환·삭제, 아니면 보기 링크만 */
export function DocumentList({ docs, dict, lang, owner = false }: { docs: DocRow[]; dict: Dictionary; lang: Locale; owner?: boolean }) {
  const t = dict.docs;
  if (docs.length === 0) return <p className="text-sm text-slate-500">{owner ? t.empty : t.noneShared}</p>;
  return (
    <ul className="divide-y rounded-xl border text-sm">
      {docs.map((d) => (
        <li key={d.id} className="space-y-1 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <Pill>{t.kinds[d.kind as keyof typeof t.kinds] ?? d.kind}</Pill>
              <a href={`/api/documents/${d.id}`} target="_blank" rel="noopener noreferrer" className="truncate font-medium text-brand-700 hover:underline">
                {d.title}
              </a>
              {d.status !== "FILED" && <Pill tone={tone(d.status)}>{t.status[d.status as keyof typeof t.status] ?? d.status}</Pill>}
            </span>
            {owner && (
              <span className="flex items-center gap-3 text-xs">
                <form action={setDocumentShare}>
                  <input type="hidden" name="id" value={d.id} />
                  <input type="hidden" name="share" value={d.shareWithOrgs ? "0" : "1"} />
                  <button className="text-slate-600 hover:underline">{d.shareWithOrgs ? t.stopSharing : t.startSharing}</button>
                </form>
                <form action={deleteDocument}>
                  <input type="hidden" name="id" value={d.id} />
                  <button className="font-medium text-red-600 hover:underline">{dict.profile.remove}</button>
                </form>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {date(d.createdAt, lang)} · {Math.max(1, Math.round(d.size / 1024))} KB{owner ? ` · ${d.shareWithOrgs ? t.shared : t.private}` : ""}
          </p>
          {d.status === "REJECTED" && d.reviewNote && <p className="text-xs text-red-700">{d.reviewNote}</p>}
        </li>
      ))}
    </ul>
  );
}
