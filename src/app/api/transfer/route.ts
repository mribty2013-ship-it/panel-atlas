import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { canTransfer, transferCustomer } from "@/lib/ownership";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user) return redirectTo("/connexion");
  const form = await request.formData();
  const subscriptionId = textField(form, "subscriptionId");
  const targetResellerId = textField(form, "targetResellerId") || textField(form, `target-${subscriptionId}`);
  const back = user.role === "admin" ? "/admin/clients-proteges" : "/reseller/clients";
  if (!(await canTransfer(user, subscriptionId, targetResellerId))) return redirectTo(back);
  await transferCustomer({ subscriptionId, targetResellerId, actorUserId: user.id });
  return redirectTo(back);
}
