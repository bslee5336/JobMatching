import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { Icon } from "./ui";

/** 요금제 한도에 걸린 기능 안내 → 요금제 화면 */
export function PlanNotice({ lang, dict, text }: { lang: Locale; dict: Dictionary; text: string }) {
  return (
    <p className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-100 bg-violet-50 px-3.5 py-2.5 text-sm text-violet-900">
      <Icon name="sparkles" className="size-4 shrink-0 text-violet-600" />
      <span>{text}</span>
      <Link href={`/${lang}/org/billing`} className="font-semibold underline">
        {dict.billing.seePlans}
      </Link>
    </p>
  );
}
