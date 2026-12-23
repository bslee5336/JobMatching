import "server-only";
import { db } from "@/lib/db";
import { ipKey } from "@/lib/domain/signupGuard";

/**
 * 고정 창 요청 제한. key별로 windowSec 동안 limit회까지 허용한다 (DB에 저장하므로 재시작해도 유지).
 * 허용이면 true. DB 오류가 나면 서비스를 막지 않도록 허용한다.
 */
export async function allow(key: string, limit: number, windowSec: number): Promise<boolean> {
  try {
    const rows = await db.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimit" ("key", "count", "windowStart") VALUES (${key}, 1, now())
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimit"."windowStart" < now() - make_interval(secs => ${windowSec}) THEN 1 ELSE "RateLimit"."count" + 1 END,
        "windowStart" = CASE WHEN "RateLimit"."windowStart" < now() - make_interval(secs => ${windowSec}) THEN now() ELSE "RateLimit"."windowStart" END
      RETURNING "count"`;
    return (rows[0]?.count ?? 0) <= limit;
  } catch (e) {
    console.error("[ratelimit]", e);
    return true;
  }
}

/** 요청한 쪽 주소. 접속한 쪽이 적어 보낸 값은 믿지 않는다 (ipKey 설명 참고) */
export const clientIp = (h: Headers) => ipKey(h.get("x-forwarded-for"));

/** 오래된 기록 정리 (하루 지난 것) */
export async function pruneRateLimits() {
  await db.rateLimit.deleteMany({ where: { windowStart: { lt: new Date(Date.now() - 86400_000) } } });
}
