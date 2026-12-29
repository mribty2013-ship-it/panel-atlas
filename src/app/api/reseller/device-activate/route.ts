import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { lookupPendingDevice, bindPlayerDevice } from "@/lib/player";
import { createSale } from "@/lib/sales";
import { MacTransferError, transferMacLine } from "@/lib/mac-transfer";
import { audit } from "@/lib/audit";
import { sql } from "@/lib/db";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || user.role !== "reseller" || !user.resellerId || !user.tenantId) return redirectTo("/");
  const form = await request.formData();
  const mac = textField(form, "mac");
  const saved = (await cookies()).get("device_lookup")?.value;
  let key = "";
  try {
    const parsed = saved ? (JSON.parse(Buffer.from(saved, "base64url").toString("utf8")) as { mac?: string; key?: string }) : null;
    if (parsed?.mac && parsed.key && parsed.mac === mac) key = parsed.key;
  } catch {
    key = "";
  }
  const back = `/reseller/appareils?mac=${encodeURIComponent(mac)}`;
  const device = key ? await lookupPendingDevice(user.tenantId, mac, key) : null;
  if (!device) return redirectTo(`${back}&error=${encodeURIComponent("Appareil introuvable.")}`);
  if (device.status !== "pending") return redirectTo(`${back}&error=${encodeURIComponent("Cet appareil est déjà lié.")}`);
  const taken = await sql("select id from subscriptions where device_mac = $1 and status = 'active'", [device.mac]);
  if (taken.length > 0) return redirectTo(`${back}&error=${encodeURIComponent("Ce MAC est déjà actif.")}`);
  const claim = (
    await sql<{ reseller_id: string }>(
      "select reseller_id from player_mac_claims where tenant_id = $1 and mac = $2 and status = 'open'",
      [user.tenantId, device.mac],
    )
  )[0];
  if (claim && claim.reseller_id !== user.resellerId) {
    return redirectTo(`${back}&error=${encodeURIComponent("Ce MAC est rattaché à un autre vendeur.")}`);
  }
  try {
    const login = `tv.${device.mac.replace(/:/g, "").toLowerCase()}.${randomBytes(2).toString("hex")}`;
    const sale = await createSale({
      resellerId: user.resellerId,
      planId: textField(form, "planId"),
      customerName: textField(form, "name"),
      customerPhone: textField(form, "phone"),
      login,
      password: randomBytes(6).toString("hex"),
      createdVia: "manual",
      actorUserId: user.id,
      deviceFingerprint: device.mac,
    });
    await transferMacLine({
      subscriptionId: sale.subscriptionId,
      newMac: device.mac,
      deviceKey: key,
      actor: { userId: user.id, role: user.role, isAdmin: false },
    });
    await bindPlayerDevice(user.tenantId, device.mac, sale.subscriptionId);
    await sql("update subscriptions set device_label = 'IA Player' where id = $1", [sale.subscriptionId]);
    await sql(
      "update player_mac_claims set status = 'activated' where tenant_id = $1 and mac = $2 and reseller_id = $3",
      [user.tenantId, device.mac, user.resellerId],
    );
    await sql("update subscriptions set device_fingerprint = $1 where id = $2", [device.mac, sale.subscriptionId]);
    await audit(user.id, "player_activate", `Appareil ${device.mac} activé`, "subscription", sale.subscriptionId);
    (await cookies()).set("device_lookup", "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
    return redirectTo("/reseller/appareils?ok=1");
  } catch (error) {
    const message = error instanceof MacTransferError || error instanceof Error ? error.message : "Activation impossible";
    return redirectTo(`${back}&error=${encodeURIComponent(message)}`);
  }
}
