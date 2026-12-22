import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { sourceOf, viewKey } from "@/lib/domain/traffic";
import { allow, clientIp } from "@/lib/ratelimit";
import { bump, safeSource } from "@/lib/traffic";

// 공개 화면 조회 수. 날짜별 합계만 더하고 누가 봤는지는 남기지 않는다. 실패해도 화면에는 영향이 없다
const ok = () => new Response(null, { status: 204 });

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host || Number(req.headers.get("content-length") ?? "0") > 2000) return new Response(null, { status: 403 });
  if (!(await allow(`hit:${clientIp(req.headers)}`, 120, 60))) return ok();
  const b = (await req.json().catch(() => null)) as { p?: unknown; r?: unknown; u?: unknown; first?: unknown } | null;
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 500) : "");
  if (!b) return ok();
  const keys: string[] = [];
  const key = viewKey(str(b.p));
  // 기관 구성원과 운영자가 본 것은 공고·기관 조회 수에 넣지 않는다 (자기 공고를 여러 번 여는 경우)
  const user = await getCurrentUser();
  if (user && user.role !== "CANDIDATE") return ok();
  if (key) {
    const [, type, id] = key.split(":");
    const open = { where: { id: id ?? "", status: "OPEN" }, select: { id: true } };
    // 없는 id로 줄을 늘리지 못하게 실제로 공개된 것만 센다
    const real = !id || (type === "JOB" ? await db.jobPosting.findFirst(open) : type === "AGENCY_SERVICE" ? await db.agencyService.findFirst(open) : type === "UNIV_PROGRAM" ? await db.universityProgram.findFirst(open) : await db.organization.findFirst({ where: { id, verifyStatus: "VERIFIED" }, select: { id: true } }));
    if (real) keys.push(key);
  }
  if (b.first === true) keys.push("visit", await safeSource(sourceOf(str(b.u), str(b.r), host)));
  await bump(keys);
  return ok();
}
