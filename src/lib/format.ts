import type { Locale } from "@/lib/i18n/config";

const tag: Record<Locale, string> = { ko: "ko-KR", vi: "vi-VN", en: "en-US" };

export function money(amount: number, currency: string, lang: Locale) {
  return new Intl.NumberFormat(tag[lang], { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}

export function moneyRange(min: number, max: number | null | undefined, currency: string, lang: Locale) {
  return max && max !== min ? `${money(min, currency, lang)} – ${money(max, currency, lang)}` : money(min, currency, lang);
}

export function date(d: Date, lang: Locale) {
  return new Intl.DateTimeFormat(tag[lang], { year: "numeric", month: "short", day: "numeric", timeZone: "Asia/Ho_Chi_Minh" }).format(d);
}

export function dateTime(d: Date, lang: Locale) {
  return new Intl.DateTimeFormat(tag[lang], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }).format(d);
}

/** <input type="date"> 값 (YYYY-MM-DD) */
export function dateInput(d: Date | null | undefined) {
  return d ? d.toISOString().slice(0, 10) : "";
}

export function ageOf(birth: Date | null | undefined, now = new Date()) {
  if (!birth) return null;
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  return age;
}

/** "{name}" 형태 자리표시자 치환 */
export function fill(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ""));
}
