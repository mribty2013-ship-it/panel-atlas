import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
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
  const subscriptionId = textField(form, "subscriptionId");
  const back = user.role === "admin" ? "/admin/accounts" : "/reseller/clients";
  if (!subscriptionId || !(await canManageLine(user, subscriptionId))) return redirectTo(back);
  if (!(await macTransferEnabledForLine(subscriptionId))) {
    return redirectTo(`${back}?mac=${encodeURIComponent("Le transfert de MAC est désactivé.")}`);
  }
  const admin = tenantAdmin(user);
  try {
    await transferMacLine({
      subscriptionId,
      newMac: textField(form, "newMac"),
      deviceKey: textField(form, "deviceKey"),
      actor: { userId: user.id, role: user.role, isAdmin: admin },
    });
    return redirectTo(`${back}?mac=ok`);
  } catch (error) {
    const message = error instanceof MacTransferError ? error.message : "Transfert impossible";
    return redirectTo(`${back}?mac=${encodeURIComponent(message)}`);
  }
}
