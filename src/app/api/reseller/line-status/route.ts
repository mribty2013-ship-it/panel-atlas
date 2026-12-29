import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { getConnector } from "@/lib/connectors";
import { redirectTo, textField } from "@/lib/http";
import { canManageLine } from "@/lib/line-access";
import { audit } from "@/lib/audit";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user) return redirectTo("/connexion");
  const raw = textField(await request.formData(), "subscriptionId");
  const [id, status] = raw.split(":");
  if (!id || !(await canManageLine(user, id))) return redirectTo("/reseller/clients");
  const next = status === "active" ? "active" : "suspended";
  const row = (await sql<{ server_line_id: string | null; expires_at: string; tenant_id: string | null }>(
    "select server_line_id, expires_at::text, tenant_id from subscriptions where id = $1",
    [id],
  ))[0];
  const applied = next === "active" && row && new Date(row.expires_at) < new Date() ? "expired" : next;
  await sql("update subscriptions set status = $1 where id = $2", [applied, id]);
  if (row?.server_line_id) await (await getConnector(row.tenant_id)).setLineEnabled(row.server_line_id, applied === "active").catch(() => undefined);
  await audit(user.id, applied === "active" ? "enable_line" : "disable_line", `Ligne ${applied}`, "subscription", id);
  return redirectTo("/reseller/clients");
}
