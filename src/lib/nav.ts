import type { Dictionary } from "@/lib/i18n/dictionaries";

/** wide: 헤더에 바로 보이지 않고 메뉴 버튼 안에만 있는 보조 메뉴 */
export type NavItem = { path: string; label: string; wide?: boolean };

export function navItems(role: string | undefined, orgType: string | undefined, dict: Dictionary): NavItem[] {
  const n = dict.nav;
  if (!role) return [{ path: "/opportunities", label: n.opportunities }, { path: "/news", label: n.news }];
  if (role === "CANDIDATE")
    return [
      { path: "/opportunities", label: n.opportunities },
      { path: "/matches", label: n.matches },
      { path: "/chat", label: n.chat },
      { path: "/study-path", label: n.studyPath, wide: true },
      { path: "/my/applications", label: n.myApplications },
      { path: "/saved", label: n.saved, wide: true },
      { path: "/news", label: n.news, wide: true },
      { path: "/messages", label: n.messages, wide: true },
    ];
  if (role === "ORG_MEMBER" && orgType === "LABOR_AGENT")
    return [
      { path: "/org/workers", label: n.workers },
      { path: "/org/team", label: n.team, wide: true },
      { path: "/messages", label: n.messages, wide: true },
    ];
  if (role === "ORG_MEMBER")
    return [
      { path: "/org/opportunities", label: n.orgOpportunities },
      { path: "/org/applications", label: n.orgApplications },
      ...(orgType === "COMPANY" || orgType === "UNIVERSITY" ? [{ path: "/org/candidates", label: n.candidates, wide: true }] : []),
      ...(orgType === "UNIVERSITY" ? [{ path: "/org/pathways", label: n.pathways, wide: true }] : []),
      ...(orgType === "STUDY_AGENCY" ? [{ path: "/org/students", label: n.students }] : []),
      ...(orgType === "STUDY_AGENCY" || orgType === "UNIVERSITY" ? [{ path: "/org/partners", label: n.partners, wide: true }] : []),
      { path: "/org/assistant", label: n.assistant, wide: true },
      { path: "/org/team", label: n.team, wide: true },
      { path: "/messages", label: n.messages, wide: true },
    ];
  return [];
}

/** 역할에 맞는 사용 설명서 */
export function guidePath(orgType: string | undefined) {
  const who: Record<string, string> = { COMPANY: "company", STUDY_AGENCY: "agency", UNIVERSITY: "university", LABOR_AGENT: "labor" };
  return `/guide/${who[orgType ?? ""] ?? "candidate"}`;
}

/** 메뉴 버튼 안에만 더 보이는 항목 */
export function extraItems(role: string | undefined, dict: Dictionary): NavItem[] {
  if (role === "CANDIDATE") return [{ path: "/profile", label: dict.nav.profile }, { path: "/cv", label: dict.cvDoc.title }, { path: "/level-test", label: dict.levelTest.title }];
  if (role === "ORG_MEMBER") return [{ path: "/org/profile", label: dict.orgProfile.title }, { path: "/org/verify", label: dict.orgDocs.title }, { path: "/org/billing", label: dict.nav.billing }];
  return [];
}

export function adminItems(dict: Dictionary): NavItem[] {
  const n = dict.nav;
  return [
    ["launch", dict.launch.title], ["orgs", dict.admin.orgReviewTitle], ["inquiries", dict.inquiries.title], ["feedback", dict.feedback.adminTitle], ["leads", n.leads], ["leads/sources", n.leadSources], ["reports", n.reports], ["moderation", n.moderation], ["documents", n.documents], ["guardians", n.guardians], ["users", n.users], ["accounts", n.accounts], ["audit", n.audit],
    ["rules", n.rules], ["ai", n.aiAdmin], ["knowledge", n.knowledge], ["conversations", n.conversations], ["billing", n.billing], ["stats", n.stats], ["system", n.system],
  ].map(([p, label]) => ({ path: `/admin/${p}`, label }));
}
