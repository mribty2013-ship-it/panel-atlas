import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { createTrial } from "@/lib/sales";
import { lookupPendingDevice, bindPlayerDevice } from "@/lib/player";
import { normalizeMac } from "@/lib/mac";
import { MacTransferError, transferMacLine } from "@/lib/mac-transfer";
import { sql } from "@/lib/db";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId || !user.tenantId) return redirectTo("/");
  const form = await request.formData();
  const mac = normalizeMac(textField(form, "mac"));
  const key = textField(form, "key");
  if (!mac || !key) return redirectTo(`/reseller/essais?error=${encodeURIComponent("MAC ou clé invalide.")}`);
  const device = await lookupPendingDevice(user.tenantId, mac, key);
  if (!device) return redirectTo(`/reseller/essais?error=${encodeURIComponent("Aucun appareil avec ce MAC et cette clé.")}`);
  if (device.status !== "pending") return redirectTo(`/reseller/essais?error=${encodeURIComponent("Cet appareil est déjà lié.")}`);
  const taken = await sql("select id from subscriptions where device_mac = $1 and status = 'active'", [device.mac]);
  if (taken.length > 0) return redirectTo(`/reseller/essais?error=${encodeURIComponent("Ce MAC est déjà actif.")}`);
  const claim = (
    await sql<{ reseller_id: string }>(
      "select reseller_id from player_mac_claims where tenant_id = $1 and mac = $2 and status = 'open'",
      [user.tenantId, device.mac],
    )
  )[0];
  if (claim && claim.reseller_id !== user.resellerId) {
    return redirectTo(`/reseller/essais?error=${encodeURIComponent("Ce MAC est rattaché à un autre vendeur.")}`);
  }
  try {
    const trial = await createTrial({
      resellerId: user.resellerId,
      customerName: textField(form, "name"),
      customerPhone: textField(form, "phone"),
      actorUserId: user.id,
    });
    await transferMacLine({
      subscriptionId: trial.subscriptionId,
      newMac: device.mac,
      deviceKey: key,
      actor: { userId: user.id, role: user.role, isAdmin: false },
    });
    await bindPlayerDevice(user.tenantId, device.mac, trial.subscriptionId);
    await sql("update subscriptions set device_label = 'IA Player' where id = $1", [trial.subscriptionId]);
    await sql(
      "update player_mac_claims set status = 'activated' where tenant_id = $1 and mac = $2 and reseller_id = $3",
      [user.tenantId, device.mac, user.resellerId],
    );
    return redirectTo("/reseller/essais?created=1");
  } catch (error) {
    const message = error instanceof MacTransferError || error instanceof Error ? error.message : "erreur";
    return redirectTo(`/reseller/essais?error=${encodeURIComponent(message)}`);
  }
}
