export const ORG_PAGES = [
  { slug: "company", key: "COMPANY" },
  { slug: "agency", key: "STUDY_AGENCY" },
  { slug: "university", key: "UNIVERSITY" },
] as const;
export const orgPageOf = (slug: string) => ORG_PAGES.find((p) => p.slug === slug) ?? null;
