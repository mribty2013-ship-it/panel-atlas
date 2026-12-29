import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { tenantAdmin } from "@/lib/tenant-scope";
import { writeTenantSetting } from "@/lib/tenant-settings";
import { audit } from "@/lib/audit";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!tenantAdmin(admin)) return redirectTo("/");
  const enabled = textField(await request.formData(), "classicLines") === "1";
  await writeTenantSetting(admin.tenantId, "classic_lines_enabled", enabled ? "1" : "0");
  await audit(
    admin.id,
    "classic_lines_toggle",
    enabled ? "Lignes classiques activées" : "Lignes classiques désactivées",
    "tenant",
    admin.tenantId,
  );
  return redirectTo("/admin/settings");
}
