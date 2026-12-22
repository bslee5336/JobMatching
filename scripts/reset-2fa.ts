// 비상용: 휴대폰과 복구 코드를 모두 잃은 운영자의 2단계 로그인을 끈다. 서버에 접속할 수 있는 사람만 쓸 수 있다.
// 사용법: npx tsx scripts/reset-2fa.ts 이메일
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const u = email ? await db.user.findUnique({ where: { email }, select: { id: true, totpEnabledAt: true } }) : null;
  if (!u) throw new Error("사용자를 찾을 수 없습니다. 사용법: npx tsx scripts/reset-2fa.ts 이메일");
  if (!u.totpEnabledAt) return console.log("2단계 로그인이 켜져 있지 않습니다.");
  await db.$transaction([
    db.user.update({ where: { id: u.id }, data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null } }),
    db.recoveryCode.deleteMany({ where: { userId: u.id } }),
    db.session.deleteMany({ where: { userId: u.id } }),
    db.auditLog.create({ data: { actorId: u.id, action: "TWO_FACTOR_RESET", target: `User:${u.id}`, meta: { by: "SERVER_SCRIPT" } } }),
  ]);
  console.log("2단계 로그인을 껐습니다. 다시 로그인해 새로 설정하세요.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
