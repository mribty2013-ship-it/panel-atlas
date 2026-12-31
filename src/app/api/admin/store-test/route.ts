import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { tenantAdmin } from "@/lib/tenant-scope";
import { writeTenantSetting } from "@/lib/tenant-settings";
import { audit } from "@/lib/audit";
import { storeTestAllowed } from "@/lib/store-access";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!tenantAdmin(admin)) return redirectTo("/");
  if (!storeTestAllowed()) {
    await writeTenantSetting(admin.tenantId, "store_test_until", "");
    return redirectTo("/admin/settings");
  }
  const form = await request.formData();
  const enabled = textField(form, "storeTest") === "1";
  const hours = Math.min(24, Math.max(1, Number(textField(form, "hours") || "2") || 2));
  const until = enabled ? new Date(Date.now() + hours * 60 * 60 * 1000).toISOString() : "";
  await writeTenantSetting(admin.tenantId, "store_test_until", until);
  await audit(admin.id, "store_test", enabled ? `Mode test boutique ${hours} h` : "Mode test boutique arrêté", "tenant", admin.tenantId);
  return redirectTo("/admin/settings");
}
