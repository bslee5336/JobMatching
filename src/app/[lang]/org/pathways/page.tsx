import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireOrg } from "@/lib/auth/org";
import { setPathwayStatus } from "@/app/actions/pathways";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/PageHeader";
import { Pill, statusTone } from "@/components/Pill";
import { PathwayCreateForm } from "@/components/PathwayForms";
import { Alert } from "@/components/form";
import { Card, Icon, btn } from "@/components/ui";

// 대학: 어학당 → 학위과정 Pathway 패키지 (UN-06)
export default async function OrgPathwaysPage({ params }: PageProps<"/[lang]/org/pathways">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader title={dict.pathway.orgTitle} subtitle={dict.pathway.orgSubtitle} />
      <Suspense fallback={<PageSkeleton />}>
        <Pathways lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

function StatusBtn({ id, status, label, primary }: { id: string; status: string; label: string; primary?: boolean }) {
  return (
    <form action={setPathwayStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className={`${btn.base} ${primary ? btn.primary : btn.secondary} h-8 px-3 text-xs`}>{label}</button>
    </form>
  );
}

async function Pathways({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { org } = await requireOrg(lang);
  const t = dict.pathway;
  const e = dict.enums;
  if (org.type !== "UNIVERSITY") return <EmptyState>{t.unsupported}</EmptyState>;

  const [programs, pathways] = await Promise.all([
    db.universityProgram.findMany({ where: { orgId: org.id, status: { not: "CLOSED" } }, orderBy: { intake: "asc" } }),
    db.pathway.findMany({ where: { orgId: org.id }, orderBy: { createdAt: "desc" }, include: { _count: { select: { applications: true } } } }),
  ]);
  const byId = new Map((await db.universityProgram.findMany({ where: { orgId: org.id } })).map((p) => [p.id, p]));
  const label = (p: (typeof programs)[number]) => `${p.title} (${e.studyLevel[p.level as keyof typeof e.studyLevel] ?? p.level}${p.intake ? `, ${p.intake}` : ""})`;
  const verified = org.verifyStatus === "VERIFIED";

  return (
    <div className="space-y-6">
      {!verified && <Alert tone="info">{dict.orgOpp.notVerified}</Alert>}
      <Card className="p-5">
        <h2 className="mb-4 font-semibold">{t.new}</h2>
        <PathwayCreateForm
          dict={dict}
          langPrograms={programs.filter((p) => p.level === "LANG").map((p) => ({ id: p.id, label: label(p) }))}
          degreePrograms={programs.filter((p) => p.level !== "LANG").map((p) => ({ id: p.id, label: label(p) }))}
        />
      </Card>

      {pathways.length === 0 ? (
        <EmptyState>{t.empty}</EmptyState>
      ) : (
        <div className="space-y-3">
          {pathways.map((pw) => {
            const a = byId.get(pw.langProgramId);
            const b = byId.get(pw.degreeProgramId);
            const bothOpen = a?.status === "OPEN" && b?.status === "OPEN";
            return (
              <Card key={pw.id} className="space-y-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{pw.title}</p>
                    <p className="text-xs text-slate-500">{t.applicants.replace("{n}", String(pw._count.applications))}</p>
                  </div>
                  <Pill tone={statusTone(pw.status)}>{e.oppStatus[pw.status as keyof typeof e.oppStatus] ?? pw.status}</Pill>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Pill tone="brand">1 · {a ? label(a) : "—"}</Pill>
                  <Icon name="arrow" className="size-4 text-slate-400" />
                  <Pill tone="violet">2 · {b ? label(b) : "—"}</Pill>
                  {pw.minTopik && <span className="text-xs text-slate-500">({t.condition.replace("{n}", String(pw.minTopik))})</span>}
                </div>
                {!bothOpen && pw.status !== "CLOSED" && <p className="text-xs text-amber-700">{t.needOpen}</p>}
                <div className="flex flex-wrap gap-2">
                  {pw.status !== "OPEN" && verified && bothOpen && <StatusBtn id={pw.id} status="OPEN" label={dict.orgOpp.publish} primary />}
                  {pw.status === "OPEN" && <StatusBtn id={pw.id} status="CLOSED" label={dict.orgOpp.close} />}
                  {pw.status === "CLOSED" && <StatusBtn id={pw.id} status="DRAFT" label={dict.orgOpp.toDraft} />}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
