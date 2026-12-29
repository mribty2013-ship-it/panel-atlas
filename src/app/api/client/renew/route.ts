import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { renewSale } from "@/lib/sales";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || user.role !== "customer") return redirectTo("/");
  const form = await request.formData();
  try {
    await renewSale({
      subscriptionId: textField(form, "subscriptionId"),
      planId: textField(form, "planId"),
      customerUserId: user.id,
      actorUserId: user.id,
    });
  } catch {
    return redirectTo("/client?error=1");
  }
  return redirectTo("/client");
}
