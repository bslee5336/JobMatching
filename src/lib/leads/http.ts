import "server-only";
import { lookup } from "node:dns/promises";
import { isPrivateIp } from "@/lib/domain/leads";

// 바깥 서버 호출 공통. 오류 메시지에 URL(인증키 포함)을 넣지 않는다 — 화면과 오류 기록에 남기 때문.

export class SourceError extends Error {}

const UA = "KBridge-Sync/1.0";

async function readLimited(res: Response, maxBytes: number) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += c.length;
    if (size > maxBytes) throw new SourceError("response too large");
    chunks.push(c);
  }
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}

/** 정해진 공공 API 호출 */
export async function getApi(base: string, params: Record<string, string | number>, opts: { timeoutMs?: number; maxBytes?: number } = {}) {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  let res: Response;
  try {
    res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000), cache: "no-store" });
  } catch (e) {
    throw new SourceError(`${url.host}: ${e instanceof Error && e.name === "TimeoutError" ? "timeout" : "connection failed"}`);
  }
  const text = await readLimited(res, opts.maxBytes ?? 20_000_000);
  return { ok: res.ok, status: res.status, text, host: url.host };
}

/** 운영자가 넣은 주소 읽기: 사설망 주소를 막고, 넘어가는 주소(redirect)마다 다시 확인한다 */
export async function getPublicUrl(start: string) {
  let url = new URL(start);
  for (let hop = 0; hop < 4; hop++) {
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new SourceError("unsupported protocol");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const addrs = await lookup(host, { all: true }).catch(() => []);
    if (addrs.length === 0) throw new SourceError(`${host}: not found`);
    if (addrs.some((a) => isPrivateIp(a.address))) throw new SourceError(`${host}: private address`);
    let res: Response;
    try {
      res = await fetch(url, { redirect: "manual", headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
    } catch {
      throw new SourceError(`${host}: connection failed`);
    }
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) {
      url = new URL(next, url);
      continue;
    }
    if (!res.ok) throw new SourceError(`${host}: HTTP ${res.status}`);
    return readLimited(res, 3_000_000);
  }
  throw new SourceError("too many redirects");
}
