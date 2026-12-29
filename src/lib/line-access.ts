import { sql } from "./db";
import type { SessionUser } from "./auth";

export async function canManageLine(user: SessionUser, subscriptionId: string): Promise<boolean> {
  if (user.role === "admin") {
    if (user.isPlatform || !user.tenantId) return false;
    const rows = await sql("select id from subscriptions where id = $1 and tenant_id = $2", [subscriptionId, user.tenantId]);
    return rows.length > 0;
  }
  if (user.role !== "reseller" || !user.resellerId) return false;
  const rows = await sql(
    `select s.id from subscriptions s
     join resellers r on r.id = s.reseller_id
     where s.id = $1 and (s.reseller_id = $2 or r.parent_reseller_id = $2)`,
    [subscriptionId, user.resellerId],
  );
  return rows.length > 0;
}
