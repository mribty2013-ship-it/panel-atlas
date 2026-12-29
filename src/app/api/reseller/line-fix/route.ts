import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { canManageLine } from "@/lib/line-access";
import { applyFix } from "@/lib/health";
import { renewSale } from "@/lib/sales";
import { sql } from "@/lib/db";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user) return redirectTo("/connexion");
  const form = await request.formData();
  const id = textField(form, "id");
  const action = textField(form, "action");
  if (!id || !(await canManageLine(user, id))) return redirectTo("/reseller/sante");
  if (action === "extend") {
    const plan = (await sql<{ id: string }>("select id from plans where code = 'm1'"))[0];
    if (plan) {
      await renewSale({ subscriptionId: id, planId: plan.id, actorUserId: user.id }).catch(() => undefined);
      await applyFix(id, "extend", user.id).catch(() => undefined);
    }
  } else {
    await applyFix(id, action, user.id).catch(() => undefined);
  }
  return redirectTo("/reseller/sante");
}
