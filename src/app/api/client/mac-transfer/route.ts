import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { normalizeMac } from "@/lib/mac";
import { macTransferEnabledForLine } from "@/lib/mac-access";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || user.role !== "customer") return redirectTo("/connexion");
  const form = await request.formData();
  const newMac = normalizeMac(textField(form, "newMac"));
  if (!newMac) return redirectTo("/client?mac=invalide");
  const sub = (
    await sql<{ id: string; tenant_id: string | null }>(
      "select id, tenant_id from subscriptions where customer_user_id = $1 order by created_at desc limit 1",
      [user.id],
    )
  )[0];
  if (!sub) return redirectTo("/client");
  if (!(await macTransferEnabledForLine(sub.id))) return redirectTo("/client");
  const pending = await sql(
    "select id from mac_transfer_requests where subscription_id = $1 and status = 'pending'",
    [sub.id],
  );
  if (pending.length > 0) return redirectTo("/client?mac=deja");
  await sql(
    `insert into mac_transfer_requests (subscription_id, tenant_id, customer_user_id, new_mac, device_key)
     values ($1, $2, $3, $4, $5)`,
    [sub.id, sub.tenant_id, user.id, newMac, textField(form, "deviceKey") || null],
  );
  return redirectTo("/client?mac=demande");
}
