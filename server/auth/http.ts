import { createHash } from "node:crypto";
import { BlockList, isIP } from "node:net";
import type { PrismaClient } from "../../generated/prisma/client";
import { authOrigins, readTrustedProxies } from "./config";

export function authJson(data: unknown, status = 200, headers?: HeadersInit) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Cache-Control", "no-store");
  return Response.json(data, { status, headers: responseHeaders });
}

export function checkOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return origin !== null && authOrigins().origins.includes(origin);
}

export async function readAuthJson(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new Error("INVALID_BODY");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("INVALID_BODY");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 16_384) { await reader.cancel(); throw new Error("INVALID_BODY"); }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function normalizeIp(raw: string): string | null {
  const trimmed = raw.trim().replace(/^\[|\]$/g, "");
  if (!trimmed) return null;
  const candidate = trimmed.startsWith("::ffff:") && isIP(trimmed.slice(7)) === 4 ? trimmed.slice(7) : trimmed;
  return isIP(candidate) ? candidate : null;
}

let cachedProxyKey = "";
let cachedProxyList = new BlockList();

function trustedProxyList() {
  const entries = readTrustedProxies();
  const key = entries.join(",");
  if (key === cachedProxyKey) return cachedProxyList;
  const list = new BlockList();
  for (const entry of entries) {
    const [addr, prefixRaw] = entry.split("/");
    const ip = normalizeIp(addr);
    if (!ip) continue;
    const type = isIP(ip) === 6 ? "ipv6" : "ipv4";
    if (prefixRaw === undefined) {
      list.addAddress(ip, type);
    } else {
      const prefix = Number(prefixRaw);
      if (Number.isInteger(prefix) && prefix >= 0 && prefix <= (type === "ipv6" ? 128 : 32)) {
        list.addSubnet(ip, prefix, type);
      }
    }
  }
  cachedProxyKey = key;
  cachedProxyList = list;
  return list;
}

export function clientIpFromHeaders(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const ips = forwarded.split(",").map(normalizeIp).filter((ip): ip is string => ip !== null);
    const proxies = trustedProxyList();
    for (let i = ips.length - 1; i >= 0; i--) {
      const ip = ips[i];
      if (!proxies.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4")) return ip;
    }
    if (ips.length > 0) return ips[0];
  }
  const realIp = headers.get("x-real-ip");
  return realIp ? normalizeIp(realIp) : null;
}

/** Atomic, shared across Node processes; keys do not store raw emails. */
export async function allowAuthAttempt(database: PrismaClient, action: string, email: string, limit: number, windowSeconds = 60) {
  const key = `account:${action}:${createHash("sha256").update(email).digest("hex")}`;
  const now = Date.now();
  const rows = await database.$queryRaw<{ count: number }[]>`
    INSERT INTO app.auth_rate_limits (id, key, count, last_request)
    VALUES (gen_random_uuid(), ${key}, 1, ${BigInt(now)})
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN app.auth_rate_limits.last_request < ${BigInt(now - windowSeconds * 1000)} THEN 1 ELSE app.auth_rate_limits.count + 1 END,
      last_request = CASE WHEN app.auth_rate_limits.last_request < ${BigInt(now - windowSeconds * 1000)} THEN ${BigInt(now)} ELSE app.auth_rate_limits.last_request END
    RETURNING count
  `;
  return rows[0].count <= limit;
}
