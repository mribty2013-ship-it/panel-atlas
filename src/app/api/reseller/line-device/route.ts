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
  const form = await request.formData();
  const resetId = textField(form, "reset");
  const id = resetId || textField(form, "subscriptionId");
  const max = resetId ? 1 : Math.min(10, Math.max(1, Number(textField(form, `max-${id}`) || 1)));
  if (!id || !(await canManageLine(user, id))) return redirectTo("/reseller/clients");
  const row = (await sql<{ server_line_id: string | null; tenant_id: string | null }>("select server_line_id, tenant_id from subscriptions where id = $1", [id]))[0];
  await sql(
    "update subscriptions set max_connections = $1, device_label = $2 where id = $3",
    [max, resetId ? "Appareil réinitialisé" : "Appareil principal", id],
  );
  if (row?.server_line_id) await (await getConnector(row.tenant_id)).setMaxConnections(row.server_line_id, max).catch(() => undefined);
  await audit(user.id, "max_connections", `Connexions max ${max}`, "subscription", id);
  return redirectTo("/reseller/clients");
}
