import type { Metadata } from "next";
import { defaultLocale, locales, type Locale } from "@/lib/i18n/config";

/** 검색엔진·공유용 사이트 주소. 빌드할 때 .env가 없어도 정식 주소를 쓴다 */
export const siteUrl = () => (process.env.APP_URL || "https://chaohan.bzcom.vn").replace(/\/$/, "");

/** 언어별 주소. path는 언어 없는 경로("" 또는 "/opportunities") */
export const languageUrls = (path: string) => ({
  ...Object.fromEntries(locales.map((l) => [l, `${siteUrl()}/${l}${path}`])),
  "x-default": `${siteUrl()}/${defaultLocale}${path}`,
});

const ogLocale: Record<Locale, string> = { ko: "ko_KR", vi: "vi_VN", en: "en_US" };

/** 설명 글을 검색 결과 길이로 자른다 */
export function snippet(text: string, max = 160) {
  const s = text.replace(/\s+/g, " ").trim();
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
}

export function pageMeta(lang: Locale, path: string, title: string, description: string): Metadata {
  const url = `${siteUrl()}/${lang}${path}`;
  const full = title.includes("K-Bridge") ? title : `${title} | K-Bridge VN`;
  const desc = snippet(description);
  return {
    title: full,
    description: desc,
    alternates: { canonical: url, languages: languageUrls(path) },
    openGraph: { title: full, description: desc, url, siteName: "K-Bridge VN", locale: ogLocale[lang], type: "website", images: [`${siteUrl()}/icons/icon-512.png`] },
    twitter: { card: "summary", title: full, description: desc },
  };
}

type JobLd = { id: string; title: string; description: string; publishedAt: Date | null; createdAt: Date; closesAt?: Date | null; headcount?: number | null; workCountry: string; region: string; salaryMin: number; salaryMax: number | null; currency: string; org: { id: string; nameKo: string; nameEn: string | null; website?: string | null } };

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** 구글 채용정보용 JobPosting (schema.org) */
export function jobPostingLd(j: JobLd, orgName: string) {
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: j.title,
    description: `<p>${escapeHtml(j.description || j.title).replace(/\n/g, "<br>")}</p>`,
    identifier: { "@type": "PropertyValue", name: "K-Bridge VN", value: j.id },
    datePosted: (j.publishedAt ?? j.createdAt).toISOString().slice(0, 10),
    ...(j.closesAt ? { validThrough: j.closesAt.toISOString() } : {}),
    ...(j.headcount ? { totalJobOpenings: j.headcount } : {}),
    hiringOrganization: { "@type": "Organization", name: orgName, ...(j.org.website ? { sameAs: j.org.website } : {}) },
    jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: j.region, addressCountry: j.workCountry } },
    baseSalary: { "@type": "MonetaryAmount", currency: j.currency, value: { "@type": "QuantitativeValue", minValue: j.salaryMin, ...(j.salaryMax ? { maxValue: j.salaryMax } : {}), unitText: "MONTH" } },
    directApply: true,
  };
}

/** <script> 안에 넣어도 태그가 닫히지 않게 */
export const ldJson = (o: object) => JSON.stringify(o).replace(/</g, "\\u003c");
