import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser, type CurrentUser } from "./session";

export async function requireUser(lang: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  return user;
}

export async function requireAdmin(lang: string): Promise<CurrentUser> {
  const user = await requireUser(lang);
  if (user.role !== "ADMIN") redirect(`/${lang}/dashboard`);
  return user;
}
