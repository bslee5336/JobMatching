"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { isLocale } from "@/lib/i18n/config";

// AD-04 상담 챗봇 안내 문서 편집. 고치기 전 내용을 KnowledgeRevision에 남기고 version을 올린다.
// 운영자가 고친 문서(editedAt)는 배포 때 시드가 덮어쓰지 않는다.

export type KbState = { error?: string; v: number } | undefined;

const Article = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{1,60}$/),
  locale: z.enum(["ko", "vi", "en"]),
  title: z.string().trim().min(2).max(200),
  body: z.string().trim().min(10).max(8000),
  sourceUrl: z
    .string()
    .trim()
    .max(500)
    .refine((u) => u.startsWith("/") || /^https:\/\/[^\s]+$/.test(u)),
  tags: z.string().max(400).default(""),
});

async function admin() {
  const me = await getCurrentUser();
  return me?.role === "ADMIN" ? me : null;
}

export async function saveArticle(_prev: KbState, formData: FormData): Promise<KbState> {
  const v = Date.now();
  const me = await admin();
  if (!me) return { error: "forbidden", v };
  const lang = String(formData.get("lang") ?? "");
  const id = String(formData.get("id") ?? "") || null;
  const p = Article.safeParse(Object.fromEntries(formData));
  if (!p.success || !isLocale(lang)) return { error: `field:${String(p.error?.issues[0]?.path[0] ?? "invalid")}`, v };
  const tags = [...new Set(p.data.tags.split(/[,\s]+/).map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 20);
  const active = formData.get("active") === "on";
  const data = { title: p.data.title, body: p.data.body, sourceUrl: p.data.sourceUrl, tags, active, editedAt: new Date(), editedById: me.id };
  let savedId: string;
  if (id) {
    const cur = await db.knowledgeArticle.findUnique({ where: { id } });
    if (!cur) return { error: "invalid", v };
    await db.$transaction([
      db.knowledgeRevision.create({ data: { articleId: id, version: cur.version, title: cur.title, body: cur.body, sourceUrl: cur.sourceUrl, tags: cur.tags, active: cur.active, editedById: cur.editedById } }),
      db.knowledgeArticle.update({ where: { id }, data: { ...data, version: cur.version + 1 } }),
      db.auditLog.create({ data: { actorId: me.id, action: "KB_UPDATED", target: `KnowledgeArticle:${id}`, meta: { slug: cur.slug, locale: cur.locale, version: cur.version + 1 } } }),
    ]);
    savedId = id;
  } else {
    const exists = await db.knowledgeArticle.findUnique({ where: { slug_locale: { slug: p.data.slug, locale: p.data.locale } } });
    if (exists) return { error: "duplicate", v };
    savedId = (await db.knowledgeArticle.create({ data: { ...data, slug: p.data.slug, locale: p.data.locale } })).id;
    await db.auditLog.create({ data: { actorId: me.id, action: "KB_CREATED", target: `KnowledgeArticle:${savedId}`, meta: { slug: p.data.slug, locale: p.data.locale } } });
  }
  redirect(`/${lang}/admin/knowledge/${savedId}?saved=1`);
}

/** 옛 버전 내용으로 되돌리기 (현재 내용은 다시 이력으로 남는다) */
export async function restoreRevision(formData: FormData) {
  const me = await admin();
  if (!me) return;
  const rev = await db.knowledgeRevision.findUnique({ where: { id: String(formData.get("revisionId") ?? "") } });
  if (!rev) return;
  const cur = await db.knowledgeArticle.findUnique({ where: { id: rev.articleId } });
  if (!cur) return;
  await db.$transaction([
    db.knowledgeRevision.create({ data: { articleId: cur.id, version: cur.version, title: cur.title, body: cur.body, sourceUrl: cur.sourceUrl, tags: cur.tags, active: cur.active, editedById: cur.editedById } }),
    db.knowledgeArticle.update({ where: { id: cur.id }, data: { title: rev.title, body: rev.body, sourceUrl: rev.sourceUrl, tags: rev.tags, active: rev.active, version: cur.version + 1, editedAt: new Date(), editedById: me.id } }),
    db.auditLog.create({ data: { actorId: me.id, action: "KB_RESTORED", target: `KnowledgeArticle:${cur.id}`, meta: { from: rev.version } } }),
  ]);
  refresh();
}
