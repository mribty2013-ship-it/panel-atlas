import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { canManageLine } from "@/lib/line-access";
import { openTicket } from "@/lib/tickets";
import { macTransferEnabled } from "@/lib/mac-access";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || user.role !== "reseller" || !user.resellerId) return redirectTo("/");
  const form = await request.formData();
  const kindRaw = textField(form, "kind");
  const kind = kindRaw === "credit" || kindRaw === "problem" ? kindRaw : "mac_exception";
  const subscriptionId = textField(form, "subscriptionId") || null;
  const back = kind === "mac_exception" ? "/reseller/clients" : "/reseller/tickets";
  try {
    if (subscriptionId && !(await canManageLine(user, subscriptionId))) return redirectTo(back);
    if (kind === "mac_exception" && !(await macTransferEnabled(user.tenantId, user.resellerId))) {
      return redirectTo(`/reseller/tickets?error=${encodeURIComponent("Le transfert de MAC est désactivé.")}`);
    }
    const line = subscriptionId
      ? (await sql<{ device_mac: string | null }>("select device_mac from subscriptions where id = $1", [subscriptionId]))[0]
      : null;
    await openTicket({
      tenantId: user.tenantId,
      openerUserId: user.id,
      openerResellerId: user.resellerId,
      parentResellerId: user.parentResellerId,
      kind,
      reason: textField(form, "reason"),
      subscriptionId,
      oldMac: line?.device_mac ?? null,
      newMac: textField(form, "newMac"),
      deviceKey: textField(form, "deviceKey") || null,
    });
    return redirectTo("/reseller/tickets?ok=1");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Demande impossible";
    return redirectTo(`/reseller/tickets?error=${encodeURIComponent(message)}`);
  }
}
