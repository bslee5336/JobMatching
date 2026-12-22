import "server-only";
import { db } from "@/lib/db";
import { EMBED_MODEL, cosine, fromBytes, type EmbedEntity } from "./embedding";

const CHUNK = 1000;

/** 한 대상과 여러 대상 사이의 의미 유사도. 임베딩이 아직 없으면 빈 Map (가점 없음) */
export async function similarities(one: { type: EmbedEntity; id: string }, many: { type: EmbedEntity; id: string }[]) {
  const out = new Map<string, number>();
  if (many.length === 0) return out;
  const anchor = await db.embedding.findFirst({ where: { model: EMBED_MODEL, entityType: one.type, entityId: one.id }, select: { vector: true } });
  if (!anchor) return out;
  const a = fromBytes(anchor.vector);
  for (const [entityType, ids] of groupBy(many)) {
    for (let i = 0; i < ids.length; i += CHUNK) {
      const rows = await db.embedding.findMany({ where: { model: EMBED_MODEL, entityType, entityId: { in: ids.slice(i, i + CHUNK) } }, select: { entityId: true, vector: true } });
      for (const r of rows) out.set(`${entityType}:${r.entityId}`, cosine(a, fromBytes(r.vector)));
    }
  }
  return out;
}

function groupBy(items: { type: EmbedEntity; id: string }[]) {
  const m = new Map<EmbedEntity, string[]>();
  for (const i of items) {
    const ids = m.get(i.type);
    if (ids) ids.push(i.id);
    else m.set(i.type, [i.id]);
  }
  return [...m];
}
