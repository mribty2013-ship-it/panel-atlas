import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { confirmOrder, resolvePaymentMethod } from "@/lib/checkout";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId || !user.tenantId) return redirectTo("/connexion");
  const form = await request.formData();
  const credits = Math.max(1, Math.min(5000, Number(textField(form, "credits") || 0)));
  const method = resolvePaymentMethod(textField(form, "method"));
  if (!method) return redirectTo("/reseller/acheter?error=1");
  const order = (
    await sql<{ id: string }>(
      `insert into payment_orders (tenant_id, reseller_id, kind, method, amount_mad, credits, status)
       values ($1, $2, 'credits', $3, $4, $5, 'pending') returning id`,
      [user.tenantId, user.resellerId, method, credits * 10, credits],
    )
  )[0];
  if (method === "mock" && order) await confirmOrder(order.id, user.id);
  return redirectTo("/reseller/acheter");
}
