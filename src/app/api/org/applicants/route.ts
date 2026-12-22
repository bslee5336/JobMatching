import { db } from "@/lib/db";
import { currentOrgMember } from "@/lib/auth/org";
import { profileInclude, toCandidateFacts } from "@/lib/candidate";
import { toCsv } from "@/lib/domain/csv";
import { evaluationSummary } from "@/lib/domain/hiring";
import { APPLICATION_STATUSES, CONTACT_APP } from "@/lib/domain/workflow";
import { ageOf, dateInput } from "@/lib/format";
import { defaultLocale, isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { loadOpportunityMap } from "@/lib/opportunities";
import { oppKindOf } from "@/lib/org-opportunities";
import { allow } from "@/lib/ratelimit";

// 지원자 목록 CSV (기업·대학). 화면과 같은 범위, 연락처는 면접 단계부터. 내려받기는 처리 기록에 남긴다
export async function GET(req: Request) {
  const me = await currentOrgMember();
  const kind = me ? oppKindOf(me.org.type) : null;
  if (!me || !kind || kind === "AGENCY_SERVICE") return new Response(null, { status: 404 });
  if (!(await allow(`csv:${me.user.id}`, 20, 3600))) return new Response("Too many requests", { status: 429 });
  const q = new URL(req.url).searchParams;
  const l = q.get("lang") ?? "";
  const dict = await getDictionary(isLocale(l) ? l : defaultLocale);
  const opp = q.get("opp");
  const stage = q.get("stage");
  const valid = stage && stage !== "PENDING_STUDENT" && (APPLICATION_STATUSES as readonly string[]).includes(stage);
  const apps = await db.application.findMany({
    where: { orgId: me.org.id, oppType: kind, status: valid ? stage : { not: "PENDING_STUDENT" }, ...(opp ? { oppId: opp } : {}) },
    orderBy: { createdAt: "desc" },
    take: 5000,
    include: { candidate: { include: { ...profileInclude, user: { select: { name: true, email: true, locale: true } } } }, evaluations: true },
  });
  const opps = await loadOpportunityMap(apps);
  const e = dict.enums;
  const f = dict.profile.fields;
  const t = dict.cvDoc;
  const rows = apps.map((a) => {
    const c = a.candidate;
    const facts = toCandidateFacts(c, c.user.locale);
    const contact = CONTACT_APP.includes(a.status);
    return [
      opps.get(a.oppId)?.data.title, e.appStatus[a.status as keyof typeof e.appStatus], dateInput(a.submittedAt ?? a.createdAt), c.user.name, ageOf(c.birthDate), c.residence,
      c.highestEdu && e.edu[c.highestEdu as keyof typeof e.edu], c.experienceMonths, c.skills.join(", "), facts.topikLevel, facts.ieltsScore, evaluationSummary(a.evaluations)?.avg,
      contact ? c.user.email : t.contactLater, contact ? c.phone : "",
    ];
  });
  const head = [dict.orgApps.for, t.stage, dict.myApps.appliedAt, f.name, t.age, f.residence, f.highestEdu, f.experienceMonths, f.skills, "TOPIK", "IELTS", t.score, dict.auth.email, f.phone];
  await db.auditLog.create({ data: { actorId: me.user.id, action: "APPLICANTS_EXPORTED", target: `Organization:${me.org.id}`, meta: { rows: rows.length, opp, stage: valid ? stage : null } } });
  return new Response(toCsv([head, ...rows]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="applicants-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
