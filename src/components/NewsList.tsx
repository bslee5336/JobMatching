import type { listPublicNews } from "@/lib/leads/public";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { date } from "@/lib/format";
import { DeadlinePill } from "./DeadlinePill";

/** 승인된 소식: 제목·짧은 요약·원문 링크만 (본문은 옮겨 오지 않는다) */
export function NewsList({ items, lang, dict }: { items: Awaited<ReturnType<typeof listPublicNews>>; lang: Locale; dict: Dictionary }) {
  return (
    <ul className="divide-y rounded-2xl border bg-white shadow-card">
      {items.map((n) => (
        <li key={n.id} className="space-y-1.5 p-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{date(n.publishedAt ?? n.reviewedAt ?? n.firstSeenAt, lang)}</span>
            {(n.orgName ?? n.data.feed) && <span>· {n.orgName ?? n.data.feed}</span>}
            <DeadlinePill closesAt={n.closesAt} dict={dict} lang={lang} />
          </div>
          <a href={n.url!} target="_blank" rel="noopener noreferrer nofollow" className="block font-semibold break-words text-slate-900 hover:text-brand-700">
            {n.title} <span aria-hidden="true">↗</span>
          </a>
          {n.data.summary && <p className="line-clamp-3 text-sm leading-relaxed text-slate-600">{n.data.summary}</p>}
        </li>
      ))}
    </ul>
  );
}
