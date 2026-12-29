import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { createSale } from "@/lib/sales";
import { macTransferEnabled } from "@/lib/mac-access";
import { normalizeMac } from "@/lib/mac";
import { MacTransferError, transferMacLine } from "@/lib/mac-transfer";
import { classicLinesEnabled } from "@/lib/classic-lines";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || user.role !== "reseller" || !user.resellerId) return redirectTo("/");
  if (!(await classicLinesEnabled(user.tenantId))) return redirectTo("/reseller/appareils");
  const form = await request.formData();
  const login = textField(form, "login").toLowerCase();
  const rawMac = textField(form, "deviceMac");
  const macOn = await macTransferEnabled(user.tenantId, user.resellerId);
  const deviceMac = macOn && rawMac ? normalizeMac(rawMac) : null;
  if (macOn && rawMac && !deviceMac) return redirectTo("/reseller/clients/new?error=MAC%20invalide");
  try {
    const sale = await createSale({
      resellerId: user.resellerId,
      planId: textField(form, "planId"),
      customerName: textField(form, "name"),
      customerPhone: textField(form, "phone"),
      customerEmail: textField(form, "email"),
      login,
      password: textField(form, "password"),
      createdVia: "manual",
      actorUserId: user.id,
    });
    if (deviceMac) {
      await transferMacLine({
        subscriptionId: sale.subscriptionId,
        newMac: deviceMac,
        deviceKey: textField(form, "deviceKey") || null,
        actor: { userId: user.id, role: user.role, isAdmin: false },
      });
    }
    return redirectTo("/reseller/clients");
  } catch (error) {
    if (error instanceof MacTransferError) {
      return redirectTo(`/reseller/clients/new?error=${encodeURIComponent(error.message)}`);
    }
    const message = error instanceof Error ? error.message : "erreur";
    const code = message.includes("Crédits") ? "credits" : encodeURIComponent(message);
    return redirectTo(`/reseller/clients/new?error=${code}`);
  }
}
