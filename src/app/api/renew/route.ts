import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { renewSale } from "@/lib/sales";

function safeBack(value: string): string {
  if (value.startsWith("/admin/") || value.startsWith("/reseller/")) return value;
  return "/";
}

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "reseller")) return redirectTo("/");
  const form = await request.formData();
  const back = safeBack(textField(form, "back"));
  const subscriptionId = textField(form, "subscriptionId");
  const sub = (
    await sql<{ reseller_id: string; parent_reseller_id: string | null; tenant_id: string | null }>(
      `select s.reseller_id, r.parent_reseller_id, s.tenant_id
       from subscriptions s join resellers r on r.id = s.reseller_id
       where s.id = $1`,
      [subscriptionId],
    )
  )[0];
  if (!sub) return redirectTo(back);
  const allowed =
    (user.role === "admin" && !user.isPlatform && user.tenantId != null && user.tenantId === sub.tenant_id) ||
    user.resellerId === sub.reseller_id ||
    (user.resellerId != null && user.resellerId === sub.parent_reseller_id && user.tenantId === sub.tenant_id);
  if (!allowed) return redirectTo("/");
  try {
    await renewSale({
      subscriptionId,
      planId: textField(form, "planId"),
      actorUserId: user.id,
    });
  } catch {
    return redirectTo(`${back}${back.includes("?") ? "&" : "?"}error=1`);
  }
  return redirectTo(back);
}
