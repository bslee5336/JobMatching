import "server-only";
import { createHash, randomBytes } from "node:crypto";

// 메일 링크용 일회용 토큰 (팀 초대, 보호자 동의). DB에는 해시만 저장한다.
export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const appUrl = () => (process.env.APP_URL ?? "").replace(/\/$/, "");
