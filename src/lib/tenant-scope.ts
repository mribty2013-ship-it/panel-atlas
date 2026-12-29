import { sql } from "./db";
import type { SessionUser } from "./auth";

export function tenantAdmin(user: SessionUser | null): user is SessionUser & { tenantId: string } {
  return Boolean(user && user.role === "admin" && !user.isPlatform && user.tenantId);
}

export async function resellerInTenant(resellerId: string, tenantId: string): Promise<boolean> {
  if (!resellerId || !tenantId) return false;
  const rows = await sql("select id from resellers where id = $1 and tenant_id = $2", [resellerId, tenantId]);
  return rows.length > 0;
}

export async function subscriptionInTenant(subscriptionId: string, tenantId: string): Promise<boolean> {
  if (!subscriptionId || !tenantId) return false;
  const rows = await sql("select id from subscriptions where id = $1 and tenant_id = $2", [subscriptionId, tenantId]);
  return rows.length > 0;
}
