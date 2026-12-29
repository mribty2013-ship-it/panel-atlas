import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readTenantSetting, writeTenantSetting } from "./tenant-settings";
import { tenantByPlayerCode } from "./player";

const hits = new Map<string, number[]>();

export function allowRate(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

export function signDeviceRequest(secret: string, timestamp: string, method: string, path: string, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${method.toUpperCase()}.${path}.${body}`).digest("hex");
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function ensureAppKey(tenantId: string): Promise<string> {
  const existing = await readTenantSetting(tenantId, "ai_player_app_key");
  if (existing) return existing;
  const created = `aip_${randomBytes(24).toString("hex")}`;
  await writeTenantSetting(tenantId, "ai_player_app_key", created);
  return created;
}

export async function rotateAppKey(tenantId: string): Promise<string> {
  const created = `aip_${randomBytes(24).toString("hex")}`;
  await writeTenantSetting(tenantId, "ai_player_app_key", created);
  return created;
}

export async function verifySignedRequest(request: Request, rawBody: string): Promise<
  | { ok: true; tenantId: string; tenantCode: string }
  | { ok: false; status: number; error: string }
> {
  const tenantCode = (request.headers.get("x-atlas-tenant") ?? "").trim().toUpperCase();
  const timestamp = (request.headers.get("x-atlas-timestamp") ?? "").trim();
  const signature = (request.headers.get("x-atlas-signature") ?? "").trim().toLowerCase();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowRate(`device:${ip}:${tenantCode}`, 40, 60_000)) {
    return { ok: false, status: 429, error: "Trop de requêtes." };
  }
  if (!tenantCode || !/^\d{10,}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(signature)) {
    return { ok: false, status: 401, error: "Signature manquante." };
  }
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return { ok: false, status: 401, error: "Horodatage expiré." };
  const tenant = await tenantByPlayerCode(tenantCode);
  if (!tenant) return { ok: false, status: 401, error: "Code serveur inconnu." };
  const secret = await ensureAppKey(tenant.id);
  const path = new URL(request.url).pathname;
  const expected = signDeviceRequest(secret, timestamp, request.method, path, rawBody);
  if (!safeEqual(expected, signature)) return { ok: false, status: 401, error: "Signature invalide." };
  return { ok: true, tenantId: tenant.id, tenantCode };
}

export function bearerToken(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}
