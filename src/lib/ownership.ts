import { randomBytes } from "node:crypto";
import { sql, withTransaction } from "./db";
import { audit } from "./audit";

export type Identity = {
  phone?: string | null;
  email?: string | null;
  login?: string | null;
  username?: string | null;
  device?: string | null;
};

export type Conflict = {
  subscriptionId: string;
  ownerResellerId: string;
  ownerName: string;
  kind: string;
  value: string;
};

export function newSignupToken(): string {
  return randomBytes(24).toString("hex");
}

export function normalizePhone(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.startsWith("212") && digits.length >= 12) return `0${digits.slice(3)}`;
  return digits;
}

export function normalizeEmail(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export async function resellerBySignupToken(token: string): Promise<{
  id: string;
  name: string;
  status: string;
  tenant_id: string | null;
} | null> {
  if (!/^[a-f0-9]{32,64}$/.test(token)) return null;
  const rows = await sql<{ id: string; name: string; status: string; tenant_id: string | null; signup_revoked: boolean }>(
    `select r.id, u.name, r.status, r.tenant_id, r.signup_revoked
     from resellers r join users u on u.id = r.user_id
     where r.signup_token = $1`,
    [token],
  );
  const row = rows[0];
  if (!row || row.signup_revoked || row.status !== "active") return null;
  return row;
}

export async function findCustomerConflict(
  tenantId: string | null,
  identity: Identity,
  ignoreResellerId?: string,
): Promise<Conflict | null> {
  const phone = normalizePhone(identity.phone);
  const email = normalizeEmail(identity.email);
  const login = (identity.login ?? "").trim().toLowerCase();
  const username = (identity.username ?? "").trim().toLowerCase();
  const device = (identity.device ?? "").trim();
  const checks: { kind: string; value: string; sql: string }[] = [];
  if (phone.length >= 8) {
    checks.push({
      kind: "phone",
      value: phone,
      sql: `regexp_replace(coalesce(s.customer_phone, ''), '\\D', '', 'g') in ($2, $3)`,
    });
  }
  if (email.includes("@")) {
    checks.push({ kind: "email", value: email, sql: `lower(coalesce(s.customer_email, '')) = $2` });
  }
  if (login) {
    checks.push({ kind: "login", value: login, sql: `lower(coalesce(u.login, '')) = $2` });
  }
  if (username) {
    checks.push({ kind: "username", value: username, sql: `lower(s.line_username) = $2 or lower(s.line_username) like $2 || '.%'` });
  }
  if (device.length >= 8) {
    checks.push({ kind: "device", value: device, sql: `s.device_fingerprint = $2` });
  }
  for (const check of checks) {
    const params: unknown[] = [tenantId];
    if (check.kind === "phone") {
      const intl = phone.startsWith("0") ? `212${phone.slice(1)}` : phone;
      params.push(phone, intl);
    } else {
      params.push(check.value);
    }
    const rows = await sql<{ id: string; reseller_id: string; owner_name: string }>(
      `select s.id, s.reseller_id, uown.name as owner_name
       from subscriptions s
       left join users u on u.id = s.customer_user_id
       join resellers r on r.id = s.reseller_id
       join users uown on uown.id = r.user_id
       where ($1::uuid is null or s.tenant_id = $1)
         and (${check.sql})
       order by s.created_at
       limit 1`,
      params,
    );
    const hit = rows[0];
    if (!hit) continue;
    if (ignoreResellerId && hit.reseller_id === ignoreResellerId) {
      return { subscriptionId: hit.id, ownerResellerId: hit.reseller_id, ownerName: hit.owner_name, kind: check.kind, value: check.value };
    }
    return { subscriptionId: hit.id, ownerResellerId: hit.reseller_id, ownerName: hit.owner_name, kind: check.kind, value: check.value };
  }
  return null;
}

export async function assertExclusiveCustomer(input: {
  resellerId: string;
  tenantId: string | null;
  identity: Identity;
  actorUserId?: string | null;
}): Promise<void> {
  const conflict = await findCustomerConflict(input.tenantId, input.identity);
  if (!conflict) return;
  if (conflict.ownerResellerId === input.resellerId) {
    throw new Error("Ce client est déjà rattaché à votre compte");
  }
  await flagPoach({
    tenantId: input.tenantId,
    subscriptionId: conflict.subscriptionId,
    ownerResellerId: conflict.ownerResellerId,
    attemptedResellerId: input.resellerId,
    kind: conflict.kind,
    value: conflict.value,
    actorUserId: input.actorUserId ?? null,
  });
  throw new Error("Ce client appartient déjà à un autre vendeur");
}

async function flagPoach(input: {
  tenantId: string | null;
  subscriptionId: string;
  ownerResellerId: string;
  attemptedResellerId: string;
  kind: string;
  value: string;
  actorUserId: string | null;
}): Promise<void> {
  await sql(
    `insert into ownership_flags (tenant_id, subscription_id, owner_reseller_id, attempted_reseller_id, match_kind, match_value)
     values ($1, $2, $3, $4, $5, $6)`,
    [input.tenantId, input.subscriptionId, input.ownerResellerId, input.attemptedResellerId, input.kind, input.value],
  );
  const recipients = await sql<{ user_id: string }>(
    `select u.id as user_id
     from users u
     where u.role = 'admin' and u.is_platform = false and ($1::uuid is null or u.tenant_id = $1)
     union
     select parent_user.id
     from resellers attempted
     join resellers parent on parent.id = attempted.parent_reseller_id
     join users parent_user on parent_user.id = parent.user_id
     where attempted.id = $2
     union
     select owner_user.id
     from resellers owner
     join users owner_user on owner_user.id = owner.user_id
     where owner.id = $3`,
    [input.tenantId, input.attemptedResellerId, input.ownerResellerId],
  );
  const body = `Tentative de reprise client bloquée (${input.kind}).`;
  for (const row of recipients) {
    await sql(
      `insert into notifications (user_id, kind, body, href, dedupe_key)
       values ($1, 'ownership', $2, '/admin/clients-proteges', $3)
       on conflict (user_id, dedupe_key) do nothing`,
      [row.user_id, body, `ownership:${input.subscriptionId}:${input.attemptedResellerId}:${input.kind}`],
    );
  }
  await audit(
    input.actorUserId,
    "ownership_block",
    `Client protégé: ${input.kind} déjà lié à un autre vendeur`,
    "subscription",
    input.subscriptionId,
  );
}

export async function rotateSignupToken(resellerId: string, actorUserId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await sql("update resellers set signup_token = $1, signup_revoked = false where id = $2", [token, resellerId]);
  await audit(actorUserId, "rotate_link", "Lien d'inscription régénéré", "reseller", resellerId);
  return token;
}

export async function revokeSignupToken(resellerId: string, actorUserId: string): Promise<void> {
  await sql("update resellers set signup_revoked = true where id = $1", [resellerId]);
  await audit(actorUserId, "revoke_link", "Lien d'inscription révoqué", "reseller", resellerId);
}

export async function canTransfer(actor: {
  role: string;
  tenantId: string | null;
  resellerId: string | null;
  parentResellerId: string | null;
  isPlatform?: boolean;
}, subscriptionId: string, targetResellerId: string): Promise<boolean> {
  const sub = (
    await sql<{ reseller_id: string; tenant_id: string | null; parent_reseller_id: string | null }>(
      `select s.reseller_id, s.tenant_id, r.parent_reseller_id
       from subscriptions s join resellers r on r.id = s.reseller_id
       where s.id = $1`,
      [subscriptionId],
    )
  )[0];
  const target = (
    await sql<{ id: string; tenant_id: string | null; parent_reseller_id: string | null }>(
      "select id, tenant_id, parent_reseller_id from resellers where id = $1",
      [targetResellerId],
    )
  )[0];
  if (!sub || !target) return false;
  if (actor.role === "admin") {
    if (actor.isPlatform) return true;
    return Boolean(actor.tenantId && actor.tenantId === sub.tenant_id && actor.tenantId === target.tenant_id);
  }
  if (actor.tenantId && sub.tenant_id && actor.tenantId !== sub.tenant_id) return false;
  if (actor.tenantId && target.tenant_id && actor.tenantId !== target.tenant_id) return false;
  if (actor.role !== "reseller" || !actor.resellerId || actor.parentResellerId) return false;
  const sourceInTree = sub.reseller_id === actor.resellerId || sub.parent_reseller_id === actor.resellerId;
  const targetInTree = target.id === actor.resellerId || target.parent_reseller_id === actor.resellerId;
  return sourceInTree && targetInTree;
}

export async function transferCustomer(input: {
  subscriptionId: string;
  targetResellerId: string;
  actorUserId: string;
}): Promise<void> {
  await withTransaction(async (q) => {
    await q("select set_config('panel.allow_transfer', '1', true)");
    const updated = await q<{ id: string }>(
      "update subscriptions set reseller_id = $1 where id = $2 returning id",
      [input.targetResellerId, input.subscriptionId],
    );
    if (updated.length === 0) throw new Error("Client introuvable");
  });
  await audit(
    input.actorUserId,
    "transfer_customer",
    `Client transféré vers ${input.targetResellerId}`,
    "subscription",
    input.subscriptionId,
  );
}

export function resellerScopeSql(alias = "s"): string {
  return `(${alias}.reseller_id = $1 or ${alias}.reseller_id in (select id from resellers where parent_reseller_id = $1))`;
}
