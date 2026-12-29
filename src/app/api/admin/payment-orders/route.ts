import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { confirmOrder } from "@/lib/checkout";
import { tenantAdmin } from "@/lib/tenant-scope";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user) return redirectTo("/connexion");
  const form = await request.formData();
  const id = textField(form, "id");
  const decision = textField(form, "decision");
  const order = (
    await sql<{ id: string; status: string; tenant_id: string | null; reseller_id: string | null; parent_reseller_id: string | null }>(
      `select o.id, o.status, o.tenant_id, o.reseller_id, r.parent_reseller_id
       from payment_orders o
       left join resellers r on r.id = o.reseller_id
       where o.id = $1`,
      [id],
    )
  )[0];
  const adminOk = tenantAdmin(user) && order?.tenant_id === user.tenantId;
  const parentOk =
    user.role === "reseller" &&
    !user.parentResellerId &&
    user.resellerId != null &&
    user.tenantId != null &&
    order?.tenant_id === user.tenantId &&
    order.parent_reseller_id === user.resellerId;
  const back = parentOk ? "/reseller/credits" : "/admin/payments";
  if (!order || order.status !== "pending" || (!adminOk && !parentOk)) return redirectTo(adminOk || tenantAdmin(user) ? "/admin/payments" : "/");
  if (decision === "approved") await confirmOrder(order.id, user.id);
  else {
    await sql(
      "update payment_orders set status = 'rejected' where id = $1 and tenant_id = $2 and status = 'pending'",
      [id, order.tenant_id],
    );
  }
  return redirectTo(back);
}
