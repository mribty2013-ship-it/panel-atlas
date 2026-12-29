import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { audit } from "@/lib/audit";
import { redirectTo } from "@/lib/http";
import { tenantAdmin } from "@/lib/tenant-scope";
import { rotateAppKey } from "@/lib/device-auth";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!tenantAdmin(admin)) return redirectTo("/");
  await rotateAppKey(admin.tenantId);
  await audit(admin.id, "ia_player_key_rotate", "Clé application IA Player renouvelée", "tenant", admin.tenantId);
  return redirectTo("/admin/settings");
}
