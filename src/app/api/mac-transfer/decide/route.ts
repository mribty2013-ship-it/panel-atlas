import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { canManageLine } from "@/lib/line-access";
import { MacTransferError, transferMacLine } from "@/lib/mac-transfer";
import { macTransferEnabledForLine } from "@/lib/mac-access";
import { tenantAdmin } from "@/lib/tenant-scope";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user) return redirectTo("/connexion");
  const form = await request.formData();
  const id = textField(form, "requestId");
  const decision = textField(form, "decision");
  const back = user.role === "admin" ? "/admin/transferts" : "/reseller/transferts";
  const row = (
    await sql<{ id: string; subscription_id: string; new_mac: string; device_key: string | null; status: string }>(
      "select id, subscription_id, new_mac, device_key, status from mac_transfer_requests where id = $1",
      [id],
    )
  )[0];
  if (!row || row.status !== "pending" || !(await canManageLine(user, row.subscription_id))) return redirectTo(back);
  if (!(await macTransferEnabledForLine(row.subscription_id))) {
    return redirectTo(`${back}?mac=${encodeURIComponent("Le transfert de MAC est désactivé.")}`);
  }
  if (decision === "reject") {
    await sql(
      "update mac_transfer_requests set status = 'rejected', decided_by = $1, decided_at = now() where id = $2",
      [user.id, row.id],
    );
    return redirectTo(back);
  }
  const admin = tenantAdmin(user);
  try {
    await transferMacLine({
      subscriptionId: row.subscription_id,
      newMac: row.new_mac,
      deviceKey: row.device_key,
      actor: { userId: user.id, role: user.role, isAdmin: admin },
    });
    await sql(
      "update mac_transfer_requests set status = 'approved', decided_by = $1, decided_at = now() where id = $2",
      [user.id, row.id],
    );
    return redirectTo(`${back}?mac=ok`);
  } catch (error) {
    const message = error instanceof MacTransferError ? error.message : "Transfert impossible";
    return redirectTo(`${back}?mac=${encodeURIComponent(message)}`);
  }
}
