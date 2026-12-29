import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { tenantAdmin } from "@/lib/tenant-scope";
import { readTenantSetting, writeTenantSetting } from "@/lib/tenant-settings";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!tenantAdmin(admin)) return redirectTo("/");
  const form = await request.formData();
  const adapter = textField(form, "adapter") === "xtream" ? "xtream" : "mock";
  const panelUrl = textField(form, "panelUrl");
  const apiKey = textField(form, "apiKey");
  if (panelUrl) {
    let parsed: URL;
    try {
      parsed = new URL(panelUrl);
    } catch {
      return redirectTo("/admin/settings");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return redirectTo("/admin/settings");
  }
  const previousUrl = await readTenantSetting(admin.tenantId, "panel_url");
  await writeTenantSetting(admin.tenantId, "adapter", adapter);
  await writeTenantSetting(admin.tenantId, "panel_url", panelUrl);
  if (apiKey) {
    await writeTenantSetting(admin.tenantId, "panel_api_key", apiKey);
  } else if (panelUrl !== previousUrl) {
    await writeTenantSetting(admin.tenantId, "panel_api_key", "");
  }
  await writeTenantSetting(admin.tenantId, "sample_data", adapter === "mock" ? "1" : "0");
  const numbers: [string, string][] = [
    ["trial_hours", textField(form, "trialHours")],
    ["trial_daily_limit", textField(form, "trialLimit")],
    ["expiry_soon_days", textField(form, "soonDays")],
    ["payment_due_day", textField(form, "dueDay")],
    ["overdue_warn_days", textField(form, "warnDays")],
    ["overdue_block_days", textField(form, "blockDays")],
    ["low_credit", textField(form, "lowCredit")],
    ["max_connections", textField(form, "maxConnections")],
  ];
  for (const [key, value] of numbers) {
    if (!/^\d+$/.test(value)) continue;
    await writeTenantSetting(admin.tenantId, key, value);
  }
  return redirectTo("/admin/settings");
}
