import "server-only";
import { db } from "@/lib/db";

// 공개 Pathway: 패키지가 게시 중이고, 대학이 인증됐고, 두 과정이 모두 게시 중인 것

const orgSel = { select: { id: true, nameKo: true, nameVi: true, nameEn: true, region: true } } as const;

export async function listOpenPathways(filter: { programId?: string } = {}) {
  const rows = await db.pathway.findMany({
    where: {
      status: "OPEN",
      org: { verifyStatus: "VERIFIED" },
      ...(filter.programId ? { OR: [{ langProgramId: filter.programId }, { degreeProgramId: filter.programId }] } : {}),
    },
    include: { org: orgSel },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
  const ids = [...new Set(rows.flatMap((r) => [r.langProgramId, r.degreeProgramId]))];
  const programs = new Map((await db.universityProgram.findMany({ where: { id: { in: ids }, status: "OPEN" } })).map((p) => [p.id, p]));
  return rows.flatMap((r) => {
    const lang = programs.get(r.langProgramId);
    const degree = programs.get(r.degreeProgramId);
    return lang && degree ? [{ ...r, lang, degree }] : [];
  });
}

export type OpenPathway = Awaited<ReturnType<typeof listOpenPathways>>[number];
