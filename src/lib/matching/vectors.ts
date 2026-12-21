import "server-only";
import { db } from "@/lib/db";
import { EMBED_MODEL, cosine, fromBytes, type EmbedEntity } from "./embedding";

/** 한 대상과 여러 대상 사이의 의미 유사도. 임베딩이 아직 없으면 빈 Map (가점 없음) */
export async function similarities(one: { type: EmbedEntity; id: string }, many: { type: EmbedEntity; id: string }[]) {
  const out = new Map<string, number>();
  if (many.length === 0) return out;
  const rows = await db.embedding.findMany({
    where: {
      model: EMBED_MODEL,
      OR: [{ entityType: one.type, entityId: one.id }, ...groupBy(many).map(([type, ids]) => ({ entityType: type, entityId: { in: ids } }))],
    },
    select: { entityType: true, entityId: true, vector: true },
  });
  const anchor = rows.find((r) => r.entityType === one.type && r.entityId === one.id);
  if (!anchor) return out;
  const a = fromBytes(anchor.vector);
  for (const r of rows) {
    if (r === anchor) continue;
    out.set(`${r.entityType}:${r.entityId}`, cosine(a, fromBytes(r.vector)));
  }
  return out;
}

function groupBy(items: { type: EmbedEntity; id: string }[]) {
  const m = new Map<EmbedEntity, string[]>();
  for (const i of items) m.set(i.type, [...(m.get(i.type) ?? []), i.id]);
  return [...m];
}
