import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { createStoreAccess, revokeStoreAccess } from "@/lib/store-access";
import { cookies } from "next/headers";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId || !user.tenantId) return redirectTo("/connexion");
  const form = await request.formData();
  const action = textField(form, "action");
  if (action === "revoke") {
    await revokeStoreAccess({
      accessId: textField(form, "id"),
      resellerId: user.resellerId,
      tenantId: user.tenantId,
      actorUserId: user.id,
    });
    return redirectTo("/reseller/boutique");
  }
  const kind = textField(form, "kind") === "code" ? "code" : "link";
  const days = Number(textField(form, "days") || "7");
  const created = await createStoreAccess({
    tenantId: user.tenantId,
    resellerId: user.resellerId,
    actorUserId: user.id,
    kind,
    days: Number.isFinite(days) ? days : 7,
    label: textField(form, "label"),
  });
  const jar = await cookies();
  jar.set("store_access_once", `${kind}:${created.secret}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/reseller/boutique",
    maxAge: 120,
  });
  return redirectTo("/reseller/boutique");
}
