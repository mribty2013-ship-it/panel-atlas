import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { resellerInTenant, tenantAdmin } from "@/lib/tenant-scope";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!tenantAdmin(admin)) return redirectTo("/");
  const form = await request.formData();
  const id = textField(form, "id");
  const status = textField(form, "status") === "suspended" ? "suspended" : "active";
  if (!(await resellerInTenant(id, admin.tenantId))) return redirectTo("/admin/resellers");
  await sql("update resellers set status = $1 where id = $2 and tenant_id = $3", [status, id, admin.tenantId]);
  await sql(
    `update users set status = $1 where id = (select user_id from resellers where id = $2 and tenant_id = $3)`,
    [status, id, admin.tenantId],
  );
  return redirectTo(`/admin/resellers/${id}`);
}
