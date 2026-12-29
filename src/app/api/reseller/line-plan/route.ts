import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { canManageLine } from "@/lib/line-access";
import { audit } from "@/lib/audit";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user) return redirectTo("/connexion");
  const form = await request.formData();
  const id = textField(form, "subscriptionId");
  const planId = textField(form, `plan-${id}`);
  if (!id || !(await canManageLine(user, id)) || !planId) return redirectTo("/reseller/clients");
  await sql("update subscriptions set plan_id = $1 where id = $2", [planId, id]);
  await audit(user.id, "change_plan", "Formule modifiée", "subscription", id);
  return redirectTo("/reseller/clients");
}
