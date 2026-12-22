import type { MetadataRoute } from "next";
import { openNow, publicOrgWhere } from "@/lib/publicWhere";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { GUIDE_WHO } from "@/content/guides";
import { OPP_SLUG } from "@/lib/domain/catalog";
import { locales } from "@/lib/i18n/config";
import { languageUrls, siteUrl } from "@/lib/site";


/** 공개 화면: 고정 화면 + 공개된 공고·과정·서비스 + 인증된 기관. 언어별 주소를 서로 연결한다 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const rest = { select: { id: true, updatedAt: true }, orderBy: { updatedAt: "desc" as const }, take: 4000 };
  const q = { where: openNow(), ...rest };
  const [jobs, services, programs, orgs] = await Promise.all([
    db.jobPosting.findMany(q),
    db.agencyService.findMany({ where: publicOrgWhere, ...rest }),
    db.universityProgram.findMany(q),
    db.organization.findMany({ where: { verifyStatus: "VERIFIED" }, select: { id: true, updatedAt: true }, take: 4000 }),
  ]);
  const paths: { path: string; at?: Date }[] = [
    ...["", "/opportunities", "/pathways", "/news", "/for/company", "/for/agency", "/for/university", ...GUIDE_WHO.map((w) => `/guide/${w}`), "/signup", "/terms", "/privacy"].map((path) => ({ path })),
    ...jobs.map((r) => ({ path: `/opportunities/${OPP_SLUG.JOB}/${r.id}`, at: r.updatedAt })),
    ...services.map((r) => ({ path: `/opportunities/${OPP_SLUG.AGENCY_SERVICE}/${r.id}`, at: r.updatedAt })),
    ...programs.map((r) => ({ path: `/opportunities/${OPP_SLUG.UNIV_PROGRAM}/${r.id}`, at: r.updatedAt })),
    ...orgs.map((r) => ({ path: `/orgs/${r.id}`, at: r.updatedAt })),
  ];
  return paths.flatMap(({ path, at }) => locales.map((l) => ({ url: `${siteUrl()}/${l}${path}`, ...(at ? { lastModified: at } : {}), alternates: { languages: languageUrls(path) } })));
}
