import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { audit } from "@/lib/audit";
import { resellerInTenant, tenantAdmin } from "@/lib/tenant-scope";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!tenantAdmin(admin)) return redirectTo("/");
  const form = await request.formData();
  const amount = Number(textField(form, "amount"));
  const paidAt = textField(form, "paidAt");
  const resellerId = textField(form, "resellerId");
  if (!Number.isFinite(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) {
    return redirectTo("/admin/payments");
  }
  if (!(await resellerInTenant(resellerId, admin.tenantId))) return redirectTo("/admin/payments");
  await sql(
    `insert into payments (reseller_id, amount_mad, paid_at, method, note, recorded_by)
     values ($1, $2, $3, $4, $5, $6)`,
    [resellerId, amount, paidAt, textField(form, "method"), textField(form, "note"), admin.id],
  );
  await audit(admin.id, "payment", `Paiement enregistré ${amount}`, "reseller", resellerId);
  return redirectTo("/admin/payments");
}
