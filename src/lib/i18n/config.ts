export const locales = ["vi", "ko", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "vi";

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

export const localeLabels: Record<Locale, string> = {
  vi: "Tiếng Việt",
  ko: "한국어",
  en: "English",
};
