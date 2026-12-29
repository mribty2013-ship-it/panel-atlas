import { headers } from "next/headers";
import { sql } from "./db";

export type Tenant = {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  color_primary: string;
  color_accent: string;
  custom_domain: string | null;
  plan_code: string;
  line_limit: number;
  status: string;
  trial_ends_at: string | null;
  paid_until: string | null;
  contact_whatsapp: string | null;
};

export async function tenantById(id: string | null): Promise<Tenant | null> {
  if (!id) return null;
  const rows = await sql<Tenant>("select * from tenants where id = $1", [id]);
  return rows[0] ?? null;
}

export async function tenantFromHost(): Promise<Tenant | null> {
  const host = (await headers()).get("host")?.split(":")[0]?.toLowerCase() ?? "";
  if (!host) return null;
  const rows = await sql<Tenant>("select * from tenants where lower(custom_domain) = $1", [host]);
  return rows[0] ?? null;
}

export async function activeLineCount(tenantId: string): Promise<number> {
  const rows = await sql<{ n: string }>(
    `select count(*)::text as n from subscriptions
     where tenant_id = $1 and status = 'active' and expires_at >= now()`,
    [tenantId],
  );
  return Number(rows[0]?.n ?? 0);
}

export function tenantBlocked(tenant: Tenant | null): boolean {
  if (!tenant) return false;
  if (tenant.status === "suspended") return true;
  if (tenant.status === "trial" && tenant.trial_ends_at && new Date(tenant.trial_ends_at) < new Date()) return true;
  if (tenant.paid_until && tenant.status === "active" && tenant.paid_until < new Date().toISOString().slice(0, 10)) return true;
  return false;
}
