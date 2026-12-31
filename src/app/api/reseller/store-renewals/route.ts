import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { decideStoreRenewal } from "@/lib/store-access";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId || !user.tenantId) return redirectTo("/connexion");
  const form = await request.formData();
  try {
    await decideStoreRenewal({
      requestId: textField(form, "id"),
      resellerId: user.resellerId,
      tenantId: user.tenantId,
      actorUserId: user.id,
      approve: textField(form, "decision") === "approved",
    });
  } catch {
    return redirectTo("/reseller/boutique?error=1");
  }
  return redirectTo("/reseller/boutique");
}
