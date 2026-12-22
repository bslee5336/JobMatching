"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { currentOrgMember } from "@/lib/auth/org";
import { COLUMNS, IMPORT_MAX_ROWS, mapHeader, rowToForm } from "@/lib/domain/oppImport";
import { parseOpportunity, type OppError, type ParsedOpp } from "@/lib/domain/oppInput";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { readTable } from "@/lib/importFile";
import { oppKindOf } from "@/lib/org-opportunities";
import { storeOpportunity } from "@/lib/oppStore";
import { allow } from "@/lib/ratelimit";
import { policy } from "@/lib/rules";

export type ImportRow = { line: number; title: string; error?: OppError; fields?: string[] };
export type ImportState = { error?: "forbidden" | "file" | "columns" | "empty" | "tooMany" | "rate"; missing?: string[]; rows?: ImportRow[]; created?: number } | undefined;

const MAX_BYTES = 900 * 1024; // 서버 액션 본문 한도(1MB) 안쪽

/**
 * 일괄 등록. 먼저 확인(check)만 하고, 문제가 없으면 임시 저장(save)한다. 한 줄이라도 틀리면 아무것도 저장하지 않는다.
 * 파일은 두 번 다 새로 읽는다 — 확인한 결과를 브라우저에서 받아 믿지 않는다.
 */
export async function importOpportunities(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const me = await currentOrgMember();
  const kind = me ? oppKindOf(me.org.type) : null;
  if (!me || !kind || me.org.verifyStatus === "SUSPENDED") return { error: "forbidden" };
  if (!(await allow(`import:${me.org.id}`, 40, 3600))) return { error: "rate" };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size < 8 || file.size > MAX_BYTES) return { error: "file" };
  const table = await readTable(Buffer.from(await file.arrayBuffer()));
  if (!table) return { error: "file" };
  const dicts = await Promise.all((["ko", "vi", "en"] as const).map(getDictionary));
  const { at, missing } = mapHeader(kind, table[0] ?? [], dicts);
  if (missing.length) return { error: "columns", missing };
  const body = table.slice(1);
  if (body.length === 0) return { error: "empty" };
  if (body.length > IMPORT_MAX_ROWS) return { error: "tooMany" };

  const good: ParsedOpp[] = [];
  const rows = body.map((r, i): ImportRow => {
    const { fd: form, unknown } = rowToForm(kind, r, at, dicts);
    const line = i + 2;
    const title = (r[at.get("title") ?? -1] ?? "").trim().slice(0, 120);
    const p = parseOpportunity(kind, form, policy().forbiddenVisas);
    if ("error" in p) return { line, title, error: p.error, fields: p.fields.length ? p.fields : unknown };
    // 목록 칸의 모르는 값은 검사에서 조용히 빠지므로 여기서 알린다
    if (unknown.length) return { line, title, error: "invalid", fields: unknown };
    good.push(p);
    return { line, title };
  });
  if (fd.get("op") !== "save" || rows.some((r) => r.error)) return { rows };
  for (const p of good) await storeOpportunity(p, me.org.id, null, {});
  await db.auditLog.create({ data: { actorId: me.user.id, action: "OPP_IMPORTED", target: `Organization:${me.org.id}`, meta: { kind, rows: good.length, columns: COLUMNS[kind].filter((c) => at.has(c.key)).length } } });
  refresh();
  return { created: good.length };
}
