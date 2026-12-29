import { sql } from "./db";
import { readTenantSetting } from "./tenant-settings";

export function exceptionQuota(activeLines: number, perThousand: number): number {
  const active = Math.max(0, Math.floor(activeLines));
  const rate = Math.max(0, Math.floor(perThousand));
  return Math.floor(active / 1000) * rate;
}

export async function tenantMacTransferOn(tenantId: string | null): Promise<boolean> {
  if (!tenantId) return false;
  return (await readTenantSetting(tenantId, "mac_transfer_enabled")) === "1";
}

export async function macTransferEnabled(tenantId: string | null, resellerId?: string | null): Promise<boolean> {
  if (!(await tenantMacTransferOn(tenantId))) return false;
  if (!resellerId) return true;
  const root = (
    await sql<{ root_id: string }>(
      "select coalesce(parent_reseller_id, id) as root_id from resellers where id = $1 and tenant_id = $2",
      [resellerId, tenantId],
    )
  )[0];
  if (!root) return false;
  const override = (
    await sql<{ enabled: boolean }>("select enabled from mac_transfer_grossiste where reseller_id = $1", [root.root_id])
  )[0];
  if (override && override.enabled === false) return false;
  return true;
}

export async function macTransferEnabledForLine(subscriptionId: string): Promise<boolean> {
  const line = (
    await sql<{ tenant_id: string | null; reseller_id: string }>(
      "select tenant_id, reseller_id from subscriptions where id = $1",
      [subscriptionId],
    )
  )[0];
  if (!line) return false;
  return macTransferEnabled(line.tenant_id, line.reseller_id);
}
