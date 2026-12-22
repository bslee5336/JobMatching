import "server-only";
import { execFile } from "node:child_process";
import { db } from "@/lib/db";
import { aiConfigured } from "@/lib/ai/claude";
import { mailConfigured } from "@/lib/notify/mail";
import { pushConfigured } from "@/lib/notify/push";
import { healthReport } from "@/lib/ops";

// 오픈 준비 점검 (Phase 13): 설정과 운영 상태를 한 화면에 모은다. 비밀값은 읽더라도 있는지만 본다.

export const MANUAL_ITEMS = ["legal", "searchConsole", "pricing"] as const;
export type ManualItem = (typeof MANUAL_ITEMS)[number];
export type LaunchKey = "mail" | "ai" | "address" | "twoFactor" | "backup" | "jobs" | "tools" | "bank" | "push" | "publicData" | "work24" | "orgs" | "postings" | ManualItem;
/** must: 오픈 전에 꼭, should: 권장, later: 나중에 해도 됨 */
export type LaunchItem = { key: LaunchKey; level: "must" | "should" | "later"; ok: boolean; manual?: boolean; test?: "mail" | "ai"; path?: string };

const JOBS_LATE_MS = 30 * 60_000;

const out = (cmd: string, args: string[]) => new Promise<string>((r) => execFile(cmd, args, { timeout: 5_000 }, (_e, so, se) => r(`${so}${se}`)));

/** 이력서를 읽는 데 필요한 프로그램과 글자 인식 언어가 있는가 */
async function toolsReady() {
  const [pdf, ppm, zip, langs] = await Promise.all([out("pdftotext", ["-v"]), out("pdftoppm", ["-v"]), out("unzip", ["-v"]), out("tesseract", ["--list-langs"])]);
  return /pdftotext/.test(pdf) && /pdftoppm/.test(ppm) && /UnZip/i.test(zip) && ["eng", "kor", "vie"].every((l) => new RegExp(`^${l}$`, "m").test(langs));
}

export async function launchItems(now = new Date()): Promise<LaunchItem[]> {
  const [h, states, admins, orgs, jobs, programs, services, tools] = await Promise.all([
    healthReport(),
    db.systemState.findMany({ where: { key: { in: ["jobs", ...MANUAL_ITEMS.map((m) => `manual:${m}`)] } } }),
    db.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { totpEnabledAt: true } }),
    db.organization.count({ where: { verifyStatus: "VERIFIED" } }),
    db.jobPosting.count({ where: { status: "OPEN" } }),
    db.universityProgram.count({ where: { status: "OPEN" } }),
    db.agencyService.count({ where: { status: "OPEN" } }),
    toolsReady(),
  ]);
  const at = new Map(states.map((s) => [s.key, s]));
  const manual = (k: ManualItem) => (at.get(`manual:${k}`)?.value as { done?: boolean } | undefined)?.done === true;
  const has = (k: string) => (process.env[k] ?? "").trim() !== "";
  const tick = at.get("jobs")?.updatedAt;
  return [
    { key: "mail", level: "must", ok: mailConfigured(), test: "mail" },
    { key: "twoFactor", level: "must", ok: admins.length > 0 && admins.every((a) => a.totpEnabledAt), path: "/account?setup=2fa" },
    { key: "legal", level: "must", ok: manual("legal"), manual: true, path: "/privacy" },
    { key: "address", level: "must", ok: /^https:\/\//.test(process.env.APP_URL ?? "") },
    { key: "backup", level: "must", ok: h.backup.ok, path: "/admin/system" },
    { key: "jobs", level: "must", ok: !!tick && now.getTime() - tick.getTime() < JOBS_LATE_MS },
    { key: "ai", level: "should", ok: aiConfigured(), test: "ai" },
    { key: "orgs", level: "should", ok: orgs > 0, path: "/admin/orgs" },
    { key: "postings", level: "should", ok: jobs + programs + services > 0, path: "/admin/leads" },
    { key: "pricing", level: "should", ok: manual("pricing"), manual: true, path: "/admin/billing" },
    { key: "bank", level: "should", ok: has("BILLING_BANK_INFO") },
    { key: "tools", level: "should", ok: tools },
    { key: "searchConsole", level: "later", ok: manual("searchConsole"), manual: true },
    { key: "publicData", level: "later", ok: has("DATA_GO_KR_KEY"), path: "/admin/leads/sources" },
    { key: "work24", level: "later", ok: has("WORK24_API_KEY"), path: "/admin/leads/sources" },
    { key: "push", level: "later", ok: pushConfigured() },
  ];
}

export async function setState(key: string, value: object) {
  await db.systemState.upsert({ where: { key }, create: { key, value }, update: { value, updatedAt: new Date() } });
}
