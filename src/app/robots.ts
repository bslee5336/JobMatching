import type { MetadataRoute } from "next";
import { locales } from "@/lib/i18n/config";
import { siteUrl } from "@/lib/site";

// 로그인해야 보이는 화면과 일회용 링크 화면은 검색에서 뺀다
const PRIVATE = ["dashboard", "admin", "profile", "my/", "org/", "matches", "chat", "notifications", "messages", "saved", "study-path", "account", "level-test", "cv", "reset", "join", "guardian", "claim", "confirm-email", "goodbye"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/api/orgs/"], disallow: ["/api/", ...locales.flatMap((l) => PRIVATE.map((p) => `/${l}/${p}`))] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
