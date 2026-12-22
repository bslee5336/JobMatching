"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";

export async function hideGuide() {
  const me = await getCurrentUser();
  if (!me) return;
  await db.user.update({ where: { id: me.id }, data: { guideHiddenAt: new Date() } });
  refresh();
}
