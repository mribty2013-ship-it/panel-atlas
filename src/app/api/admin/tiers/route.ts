import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { resellerInTenant, tenantAdmin } from "@/lib/tenant-scope";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!tenantAdmin(admin)) return redirectTo("/");
  const form = await request.formData();
  const resellerId = textField(form, "resellerId") || null;
  const back = resellerId ? `/admin/resellers/${resellerId}` : "/admin/pricing";
  if (resellerId && !(await resellerInTenant(resellerId, admin.tenantId))) return redirectTo("/admin/pricing");
  if (textField(form, "clear") === "1" && resellerId) {
    await sql("delete from price_tiers where reseller_id = $1 and tenant_id = $2", [resellerId, admin.tenantId]);
    return redirectTo(back);
  }
  const minVolume = Number(textField(form, "minVolume"));
  const unitPrice = Number(textField(form, "unitPrice"));
  const label = textField(form, "label");
  if (!Number.isFinite(minVolume) || !Number.isFinite(unitPrice) || !label) return redirectTo(back);
  await sql(
    `insert into price_tiers (reseller_id, min_volume, unit_price_mad, label, tenant_id)
     values ($1, $2, $3, $4, $5)
     on conflict do nothing`,
    [resellerId, minVolume, unitPrice, label, admin.tenantId],
  );
  return redirectTo(back);
}
