import { CLOSING_SOON_DAYS, daysLeft, isPast } from "@/lib/domain/deadline";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/format";
import { Pill } from "./Pill";

const tag: Record<Locale, string> = { ko: "ko-KR", vi: "vi-VN", en: "en-US" };
export const deadlineDate = (d: Date, lang: Locale) => new Intl.DateTimeFormat(tag[lang], { year: "numeric", month: "short", day: "numeric", timeZone: "Asia/Seoul" }).format(d);

/** 마감까지 남은 날 (한국 날짜 기준). 마감일이 없으면 아무것도 그리지 않는다 */
export function DeadlinePill({ closesAt, dict, lang }: { closesAt: Date | null; dict: Dictionary; lang: Locale }) {
  if (!closesAt) return null;
  const t = dict.deadline;
  if (isPast(closesAt)) return <Pill>{t.closed}</Pill>;
  const n = daysLeft(closesAt);
  return (
    <Pill tone={n <= CLOSING_SOON_DAYS ? "red" : n <= 10 ? "amber" : "slate"}>
      {n === 0 ? t.today : fill(t.left, { n })} · {deadlineDate(closesAt, lang)}
    </Pill>
  );
}
