import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { hashPassword } from "@/lib/password";
import { audit } from "@/lib/audit";
import { tenantAdmin } from "@/lib/tenant-scope";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user) return redirectTo("/");
  const form = await request.formData();
  const resellerId = textField(form, "resellerId");
  const password = textField(form, "password");
  if (password.length < 8) return redirectTo("/");
  const target = (
    await sql<{ user_id: string; parent_reseller_id: string | null; tenant_id: string | null }>(
      "select user_id, parent_reseller_id, tenant_id from resellers where id = $1",
      [resellerId],
    )
  )[0];
  if (!target) return redirectTo("/");
  const allowed =
    (tenantAdmin(user) && target.tenant_id === user.tenantId) ||
    (user.role === "reseller" &&
      user.resellerId != null &&
      user.resellerId === target.parent_reseller_id &&
      user.tenantId != null &&
      user.tenantId === target.tenant_id);
  if (!allowed) return redirectTo("/");
  await sql("update users set password_hash = $1 where id = $2", [hashPassword(password), target.user_id]);
  await sql("delete from sessions where user_id = $1", [target.user_id]);
  await audit(user.id, "password_reset", "Mot de passe réinitialisé", "reseller", resellerId);
  return redirectTo(user.role === "admin" ? `/admin/resellers/${resellerId}` : `/reseller/minis/${resellerId}`);
}
