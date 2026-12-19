// 최초 관리자 계정 생성: npm run db:seed
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/lib/auth/password";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("ADMIN_EMAIL / ADMIN_PASSWORD 를 .env 에 설정하세요");

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`[seed] admin already exists: ${email}`);
    return;
  }
  await db.user.create({
    data: { email, name: "Admin", role: "ADMIN", locale: "ko", passwordHash: await hashPassword(password) },
  });
  console.log(`[seed] created admin: ${email}`);
}

main().finally(() => db.$disconnect());
