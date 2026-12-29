import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { resellerBySignupToken } from "@/lib/ownership";
import { renewSale } from "@/lib/sales";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const form = await request.formData();
  const token = textField(form, "token");
  const reseller = await resellerBySignupToken(token);
  if (!reseller) return redirectTo(`/b/${encodeURIComponent(token)}`);
  const username = textField(form, "username");
  const sub = (
    await sql<{ id: string; reseller_id: string }>(
      "select id, reseller_id from subscriptions where line_username = $1",
      [username],
    )
  )[0];
  if (!sub || sub.reseller_id !== reseller.id) return redirectTo(`/b/${encodeURIComponent(token)}?error=1`);
  await renewSale({ subscriptionId: sub.id, planId: textField(form, "planId"), resellerId: reseller.id }).catch(() => undefined);
  return redirectTo(`/b/${encodeURIComponent(token)}?ok=1`);
}
