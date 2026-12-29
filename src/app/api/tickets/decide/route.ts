import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { tenantAdmin } from "@/lib/tenant-scope";
import { decideTicket } from "@/lib/tickets";
import { sql } from "@/lib/db";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user) return redirectTo("/connexion");
  const form = await request.formData();
  const admin = tenantAdmin(user);
  const back = admin ? "/admin/tickets" : "/reseller/tickets";
  const decisionRaw = textField(form, "decision");
  const decision = decisionRaw === "reject" || decisionRaw === "escalate" ? decisionRaw : "approve";
  const ticketId = textField(form, "ticketId");
  const ticket = (await sql<{ tenant_id: string | null }>("select tenant_id from tickets where id = $1", [ticketId]))[0];
  if (!ticket || ticket.tenant_id !== user.tenantId) return redirectTo(back);
  if (!admin && user.role !== "reseller") return redirectTo("/");
  try {
    await decideTicket({
      ticketId,
      actorUserId: user.id,
      actorResellerId: user.resellerId,
      isAdmin: admin,
      decision,
      comment: textField(form, "comment"),
    });
    return redirectTo(`${back}?ok=1`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Décision impossible";
    return redirectTo(`${back}?error=${encodeURIComponent(message)}`);
  }
}
