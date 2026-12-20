import "server-only";
import nodemailer from "nodemailer";

// 이메일 발송 (SMTP). 서버 .env에 SMTP_HOST·SMTP_FROM이 없으면 보내지 않는다.
// SMTP_HOST, SMTP_PORT(기본 587), SMTP_USER, SMTP_PASS, SMTP_FROM("K-Bridge VN <no-reply@...>"), SMTP_SECURE("true"면 465 TLS)

export const mailConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;
function transporter() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === "true",
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transport;
}

export async function sendMail(to: string, subject: string, text: string) {
  await transporter().sendMail({ from: process.env.SMTP_FROM, to, subject, text });
}
