import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { canManageLine } from "@/lib/line-access";
import { renewSale } from "@/lib/sales";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user) return redirectTo("/connexion");
  const form = await request.formData();
  const plan = (await sql<{ id: string }>("select id from plans where code = 'm1'"))[0];
  const one = textField(form, "one");
  const ids = one ? [one] : form.getAll("ids").map(String);
  if (!plan) return redirectTo("/reseller/clients");
  for (const id of ids) {
    if (!(await canManageLine(user, id))) continue;
    await renewSale({ subscriptionId: id, planId: plan.id, actorUserId: user.id }).catch(() => undefined);
  }
  return redirectTo("/reseller/clients");
}
