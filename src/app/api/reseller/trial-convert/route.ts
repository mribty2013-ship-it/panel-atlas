import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { convertTrial } from "@/lib/sales";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId) return redirectTo("/");
  const form = await request.formData();
  try {
    await convertTrial({
      subscriptionId: textField(form, "subscriptionId"),
      planId: textField(form, "planId"),
      resellerId: user.resellerId,
      actorUserId: user.id,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "erreur";
    return redirectTo(`/reseller/essais?error=${encodeURIComponent(message)}`);
  }
  return redirectTo("/reseller/essais");
}
