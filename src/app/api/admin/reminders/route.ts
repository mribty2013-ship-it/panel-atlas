import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { redirectTo, textField } from "@/lib/http";
import { flushReminders, queueRenewalReminders } from "@/lib/reminders";
import { tenantAdmin } from "@/lib/tenant-scope";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!tenantAdmin(user)) return redirectTo("/connexion");
  const action = textField(await request.formData(), "action");
  if (action === "flush") await flushReminders(user.tenantId);
  else await queueRenewalReminders(user.tenantId);
  return redirectTo("/admin/rappels");
}
