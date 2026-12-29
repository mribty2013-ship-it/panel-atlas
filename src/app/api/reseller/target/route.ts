import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  const form = await request.formData();
  const id = textField(form, "id");
  const target = Math.max(0, Math.floor(Number(textField(form, "target") || 0)));
  if (user?.role === "admin" && !user.isPlatform && user.tenantId) {
    await sql("update resellers set monthly_target = $1 where id = $2 and tenant_id = $3", [target, id, user.tenantId]);
    return redirectTo(`/admin/resellers/${id}`);
  }
  if (user?.resellerId && !user.parentResellerId) {
    await sql("update resellers set monthly_target = $1 where id = $2 and parent_reseller_id = $3", [target, id, user.resellerId]);
    return redirectTo(`/reseller/minis/${id}`);
  }
  return redirectTo("/");
}
