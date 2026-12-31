import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "./db";
import { audit } from "./audit";
import { renewSale } from "./sales";
import { readTenantSetting } from "./tenant-settings";

export const STORE_ACCESS_COOKIE = "store_access";
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type StoreQuery = <T>(text: string, params?: unknown[]) => Promise<T[]>;

export function hashStoreSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function storeTestAllowed(env: Record<string, string | undefined> = process.env): boolean {
  if (env.NODE_ENV === "production") return false;
  if ((env.CURSOR_APP_ID ?? "").trim()) return false;
  if ((env.DATABASE_URL ?? "").trim()) return false;
  return true;
}

export function newStoreLinkToken(): string {
  return randomBytes(24).toString("hex");
}

export function newStoreCode(): string {
  const bytes = randomBytes(10);
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

export function newStoreSessionToken(): string {
  return randomBytes(24).toString("hex");
}

function sameHash(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

export async function storeTestOpen(tenantId: string | null, query: StoreQuery = sql): Promise<boolean> {
  if (!tenantId || !storeTestAllowed()) return false;
  const rows = await query<{ value: string }>(
    "select value from tenant_settings where tenant_id = $1 and key = 'store_test_until'",
    [tenantId],
  );
  const until = rows[0]?.value ?? "";
  return Boolean(until) && new Date(until).getTime() > Date.now();
}

export async function readStoreTestUntil(tenantId: string | null): Promise<string> {
  if (!tenantId || !storeTestAllowed()) return "";
  const value = await readTenantSetting(tenantId, "store_test_until");
  return value && new Date(value).getTime() > Date.now() ? value : "";
}

type AccessRow = {
  id: string;
  tenant_id: string;
  reseller_id: string;
  expires_at: string;
  revoked_at: string | null;
};

export async function findLiveAccessBySecret(
  resellerId: string,
  secret: string,
  query: StoreQuery = sql,
): Promise<AccessRow | null> {
  const trimmed = secret.trim();
  if (!trimmed) return null;
  const hashes = [hashStoreSecret(trimmed), hashStoreSecret(trimmed.toUpperCase())];
  for (const hash of hashes) {
    const rows = await query<AccessRow & { secret_hash: string }>(
      `select id, tenant_id, reseller_id, expires_at::text, revoked_at::text, secret_hash
       from store_accesses
       where reseller_id = $1 and secret_hash = $2`,
      [resellerId, hash],
    );
    const row = rows[0];
    if (row && sameHash(row.secret_hash, hash) && !row.revoked_at && new Date(row.expires_at).getTime() > Date.now()) {
      return row;
    }
  }
  return null;
}

export async function openStoreSession(access: AccessRow, query: StoreQuery = sql): Promise<string> {
  const token = newStoreSessionToken();
  await query(
    `insert into store_access_sessions (access_id, token_hash, expires_at)
     values ($1, $2, $3)`,
    [access.id, hashStoreSecret(token), access.expires_at],
  );
  return token;
}

export async function sessionAccess(
  resellerId: string,
  sessionToken: string,
  query: StoreQuery = sql,
): Promise<AccessRow | null> {
  if (!/^[a-f0-9]{48}$/.test(sessionToken)) return null;
  const rows = await query<AccessRow>(
    `select a.id, a.tenant_id, a.reseller_id, a.expires_at::text, a.revoked_at::text
     from store_access_sessions s
     join store_accesses a on a.id = s.access_id
     where s.token_hash = $1 and a.reseller_id = $2`,
    [hashStoreSecret(sessionToken), resellerId],
  );
  const row = rows[0];
  if (!row || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) return null;
  if (row.reseller_id !== resellerId) return null;
  return row;
}

export async function codeAttemptsBlocked(ip: string, query: StoreQuery = sql): Promise<boolean> {
  const rows = await query<{ n: string }>(
    "select count(*)::text as n from store_code_attempts where ip = $1 and attempted_at > now() - interval '15 minutes'",
    [ip],
  );
  return Number(rows[0]?.n ?? 0) >= 8;
}

export async function recordCodeAttempt(ip: string, query: StoreQuery = sql): Promise<void> {
  await query("insert into store_code_attempts (ip) values ($1)", [ip]);
}

export async function createStoreAccess(input: {
  tenantId: string;
  resellerId: string;
  actorUserId: string;
  kind: "link" | "code";
  days: number;
  label: string;
  query?: StoreQuery;
}): Promise<{ id: string; secret: string; expiresAt: string }> {
  const query = input.query ?? sql;
  const days = Math.min(90, Math.max(1, Math.floor(input.days) || 7));
  const secret = input.kind === "code" ? newStoreCode() : newStoreLinkToken();
  const stored = input.kind === "code" ? secret.toUpperCase() : secret;
  const rows = await query<{ id: string; expires_at: string }>(
    `insert into store_accesses (tenant_id, reseller_id, kind, secret_hash, label, expires_at, created_by)
     values ($1, $2, $3, $4, $5, now() + ($6 || ' days')::interval, $7)
     returning id, expires_at::text`,
    [input.tenantId, input.resellerId, input.kind, hashStoreSecret(stored), input.label.slice(0, 80) || null, String(days), input.actorUserId],
  );
  await audit(input.actorUserId, "store_access_create", `Accès boutique ${input.kind}`, "store_access", rows[0].id);
  return { id: rows[0].id, secret: stored, expiresAt: rows[0].expires_at };
}

export async function revokeStoreAccess(input: {
  accessId: string;
  resellerId: string;
  tenantId: string;
  actorUserId: string;
  query?: StoreQuery;
}): Promise<boolean> {
  const query = input.query ?? sql;
  const rows = await query<{ id: string }>(
    `update store_accesses
     set revoked_at = now()
     where id = $1 and reseller_id = $2 and tenant_id = $3 and revoked_at is null
     returning id`,
    [input.accessId, input.resellerId, input.tenantId],
  );
  if (!rows[0]) return false;
  await query("delete from store_access_sessions where access_id = $1", [rows[0].id]);
  await audit(input.actorUserId, "store_access_revoke", "Accès boutique révoqué", "store_access", rows[0].id);
  return true;
}

export async function createStoreRenewalRequest(input: {
  tenantId: string;
  resellerId: string;
  subscriptionId: string;
  planId: string;
  accessId: string | null;
  query?: StoreQuery;
}): Promise<string | null> {
  const query = input.query ?? sql;
  const owned = await query<{ id: string }>(
    `select s.id from subscriptions s
     join plans p on p.id = $3 and p.active = true
     where s.id = $1 and s.reseller_id = $2 and s.tenant_id = $4`,
    [input.subscriptionId, input.resellerId, input.planId, input.tenantId],
  );
  if (!owned[0]) return null;
  const pending = await query<{ id: string }>(
    `select id from store_renewal_requests
     where subscription_id = $1 and status = 'pending'`,
    [input.subscriptionId],
  );
  if (pending[0]) return pending[0].id;
  const rows = await query<{ id: string }>(
    `insert into store_renewal_requests (tenant_id, reseller_id, subscription_id, plan_id, access_id)
     values ($1, $2, $3, $4, $5) returning id`,
    [input.tenantId, input.resellerId, input.subscriptionId, input.planId, input.accessId],
  );
  return rows[0]?.id ?? null;
}

export async function decideStoreRenewal(input: {
  requestId: string;
  resellerId: string;
  tenantId: string;
  actorUserId: string;
  approve: boolean;
  query?: StoreQuery;
}): Promise<boolean> {
  const query = input.query ?? sql;
  const claimed = await query<{ id: string; subscription_id: string; plan_id: string; reseller_id: string }>(
    `update store_renewal_requests
     set status = $4, decided_at = now(), decided_by = $5
     where id = $1 and reseller_id = $2 and tenant_id = $3 and status = 'pending'
     returning id, subscription_id, plan_id, reseller_id`,
    [input.requestId, input.resellerId, input.tenantId, input.approve ? "approved" : "rejected", input.actorUserId],
  );
  const row = claimed[0];
  if (!row) return false;
  if (input.approve) {
    try {
      await renewSale({
        subscriptionId: row.subscription_id,
        planId: row.plan_id,
        resellerId: row.reseller_id,
        actorUserId: input.actorUserId,
      });
    } catch (error) {
      await query(
        `update store_renewal_requests
         set status = 'pending', decided_at = null, decided_by = null
         where id = $1 and reseller_id = $2 and tenant_id = $3 and status = 'approved'`,
        [row.id, input.resellerId, input.tenantId],
      );
      throw error;
    }
  }
  await audit(
    input.actorUserId,
    "store_renewal_validate",
    input.approve ? "Renouvellement boutique validé" : "Renouvellement boutique refusé",
    "store_renewal",
    row.id,
  );
  return true;
}
