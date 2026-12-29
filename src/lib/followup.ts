import { sql } from "./db";
import { refreshExpired } from "./expiry";

export type FollowFilter = "active" | "soon" | "expired";

export type FollowRow = {
  id: string;
  customer_name: string;
  customer_phone: string | null;
  line_username: string;
  status: string;
  expires_at: string;
  seller: string;
  reseller_id: string;
};

export async function soonDays(tenantId: string | null = null): Promise<number> {
  const { tenantSettingNumber } = await import("./tenant-settings");
  const days = await tenantSettingNumber(tenantId, "expiry_soon_days", 7);
  if (!Number.isFinite(days) || days < 1) return 7;
  return Math.min(60, Math.floor(days));
}

function scopeSql(kind: "admin" | "grossiste" | "mini"): string {
  if (kind === "admin") return "s.tenant_id = $1";
  if (kind === "grossiste") {
    return "(s.reseller_id = $1 or s.reseller_id in (select id from resellers where parent_reseller_id = $1))";
  }
  return "s.reseller_id = $1";
}

export async function followCounts(
  kind: "admin" | "grossiste" | "mini",
  resellerId: string | null,
  tenantId: string | null = null,
): Promise<{ active: number; soon: number; expired: number; days: number }> {
  await refreshExpired();
  const scopeTenant = kind === "admin"
    ? tenantId
    : (await sql<{ tenant_id: string | null }>("select tenant_id from resellers where id = $1", [resellerId]))[0]?.tenant_id ?? null;
  const days = await soonDays(scopeTenant);
  const scope = scopeSql(kind);
  const params = kind === "admin" ? [tenantId, String(days)] : [resellerId, String(days)];
  const dayParam = kind === "admin" ? "$2" : "$2";
  const rows = await sql<{ active: string; soon: string; expired: string }>(
    `select
       count(*) filter (
         where s.status = 'active' and s.expires_at >= now() + (${dayParam} || ' days')::interval
       )::text as active,
       count(*) filter (
         where s.status = 'active' and s.expires_at >= now() and s.expires_at < now() + (${dayParam} || ' days')::interval
       )::text as soon,
       count(*) filter (
         where s.status <> 'active' or s.expires_at < now()
       )::text as expired
     from subscriptions s
     where ${scope}`,
    params,
  );
  return {
    active: Number(rows[0]?.active ?? 0),
    soon: Number(rows[0]?.soon ?? 0),
    expired: Number(rows[0]?.expired ?? 0),
    days,
  };
}

export async function followList(
  kind: "admin" | "grossiste" | "mini",
  resellerId: string | null,
  filter: FollowFilter,
  query: string,
  tenantId: string | null = null,
): Promise<FollowRow[]> {
  await refreshExpired();
  const scopeTenant = kind === "admin"
    ? tenantId
    : (await sql<{ tenant_id: string | null }>("select tenant_id from resellers where id = $1", [resellerId]))[0]?.tenant_id ?? null;
  const days = await soonDays(scopeTenant);
  const scope = scopeSql(kind);
  const params: unknown[] = kind === "admin" ? [tenantId, String(days), query] : [resellerId, String(days), query];
  const dayParam = "$2";
  const queryParam = "$3";
  const clause =
    filter === "soon"
      ? `s.status = 'active' and s.expires_at >= now() and s.expires_at < now() + (${dayParam} || ' days')::interval`
      : filter === "expired"
        ? `(s.status <> 'active' or s.expires_at < now())`
        : `s.status = 'active' and s.expires_at >= now() + (${dayParam} || ' days')::interval`;
  return sql<FollowRow>(
    `select s.id, s.customer_name, s.customer_phone, coalesce(s.device_mac, s.line_username) as line_username, s.status, s.expires_at::text,
            u.name as seller, s.reseller_id
     from subscriptions s
     join resellers r on r.id = s.reseller_id
     join users u on u.id = r.user_id
     where ${scope}
       and ${clause}
       and (${queryParam} = '' or s.customer_name ilike '%' || ${queryParam} || '%' or s.line_username ilike '%' || ${queryParam} || '%' or coalesce(s.device_mac, '') ilike '%' || ${queryParam} || '%' or coalesce(s.customer_phone, '') ilike '%' || ${queryParam} || '%')
     order by s.expires_at
     limit 60`,
    params,
  );
}

export function whatsappRenewalUrl(phone: string | null, name: string, expiresAt: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  let intl = "";
  if (digits.startsWith("212") && digits.length >= 12) intl = digits;
  else if (digits.startsWith("0") && digits.length === 10) intl = `212${digits.slice(1)}`;
  else if (digits.length >= 9) intl = digits;
  if (!intl) return null;
  const day = expiresAt.slice(0, 10);
  const text = `Bonjour ${name}, votre abonnement arrive à échéance le ${day}. Répondez à ce message pour le renouveler.\nSalam ${name}, l'abonnement dyalek ghadi ysali nhar ${day}. Jawb 3la had message ila bghiti tjadded.`;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}
