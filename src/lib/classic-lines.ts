import { readTenantSetting } from "./tenant-settings";

export async function classicLinesEnabled(tenantId: string | null | undefined): Promise<boolean> {
  if (!tenantId) return false;
  return (await readTenantSetting(tenantId, "classic_lines_enabled")) === "1";
}
