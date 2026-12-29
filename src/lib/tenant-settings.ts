import { sql } from "./db";
import { openSecret, sealSecret } from "./secret-box";

const SECRET_KEYS = new Set(["panel_url", "panel_api_key", "ai_player_app_key"]);

export async function readTenantSetting(tenantId: string, key: string): Promise<string> {
  const rows = await sql<{ value: string }>(
    "select value from tenant_settings where tenant_id = $1 and key = $2",
    [tenantId, key],
  );
  const raw = rows[0]?.value ?? "";
  if (!raw) return "";
  return SECRET_KEYS.has(key) ? openSecret(raw) : raw;
}

export async function writeTenantSetting(tenantId: string, key: string, value: string): Promise<void> {
  const stored = SECRET_KEYS.has(key) && value ? await sealSecret(value) : value;
  await sql(
    `insert into tenant_settings (tenant_id, key, value) values ($1, $2, $3)
     on conflict (tenant_id, key) do update set value = excluded.value`,
    [tenantId, key, stored],
  );
}

export async function tenantSettingNumber(tenantId: string | null, key: string, fallback: number): Promise<number> {
  if (tenantId) {
    const local = await readTenantSetting(tenantId, key);
    if (local) {
      const value = Number(local);
      if (Number.isFinite(value)) return value;
    }
  }
  const rows = await sql<{ value: string }>("select value from settings where key = $1", [key]);
  const value = Number(rows[0]?.value ?? fallback);
  return Number.isFinite(value) ? value : fallback;
}

export function platformPanelDefault(): { panelUrl: string; panelApiKey: string } {
  return {
    panelUrl: process.env.IPTV_PANEL_URL?.trim() || "",
    panelApiKey: process.env.IPTV_PANEL_API_KEY?.trim() || "",
  };
}
