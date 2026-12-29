import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { canManageLine } from "@/lib/line-access";
import { renewSale } from "@/lib/sales";
import { getConnector } from "@/lib/connectors";
import { audit } from "@/lib/audit";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { actionId?: string } | null;
  const actionId = body?.actionId ?? "";
  const action = (
    await sql<{ id: string; kind: string; payload: { subscriptionId?: string } | string; status: string; tenant_id: string | null }>(
      `select id, kind, payload, status, tenant_id from command_actions
       where id = $1 and user_id = $2 and status = 'pending' and created_at > now() - interval '10 minutes'`,
      [actionId, user.id],
    )
  )[0];
  const payload = typeof action?.payload === "string" ? (JSON.parse(action.payload) as { subscriptionId?: string }) : action?.payload;
  const subscriptionId = payload?.subscriptionId ?? "";
  if (!action || !subscriptionId || (action.tenant_id && user.tenantId && action.tenant_id !== user.tenantId) || !(await canManageLine(user, subscriptionId))) {
    return Response.json({ error: "action" }, { status: 403 });
  }
  if (action.kind === "renew") {
    const plan = (await sql<{ id: string }>("select id from plans where code = 'm1'"))[0];
    if (!plan) return Response.json({ error: "plan" }, { status: 400 });
    try {
      await renewSale({ subscriptionId, planId: plan.id, actorUserId: user.id });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Renouvellement impossible";
      return Response.json({ error: message }, { status: 400 });
    }
  } else if (action.kind === "suspend") {
    const row = (
      await sql<{ server_line_id: string | null; tenant_id: string | null }>(
        "select server_line_id, tenant_id from subscriptions where id = $1",
        [subscriptionId],
      )
    )[0];
    await sql("update subscriptions set status = 'suspended' where id = $1", [subscriptionId]);
    if (row?.server_line_id) {
      await (await getConnector(row.tenant_id)).setLineEnabled(row.server_line_id, false).catch(() => undefined);
    }
    await audit(user.id, "disable_line", "Ligne suspended", "subscription", subscriptionId);
  } else {
    return Response.json({ error: "kind" }, { status: 400 });
  }
  await sql("update command_actions set status = 'done' where id = $1 and user_id = $2", [action.id, user.id]);
  return Response.json({ ok: true });
}
