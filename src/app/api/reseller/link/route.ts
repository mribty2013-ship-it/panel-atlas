import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { revokeSignupToken, rotateSignupToken } from "@/lib/ownership";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId) return redirectTo("/connexion");
  const action = textField(await request.formData(), "action");
  if (action === "revoke") await revokeSignupToken(user.resellerId, user.id);
  else await rotateSignupToken(user.resellerId, user.id);
  return redirectTo("/reseller/lien");
}
