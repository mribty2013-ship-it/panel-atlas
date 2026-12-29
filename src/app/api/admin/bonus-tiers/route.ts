import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { tenantAdmin } from "@/lib/tenant-scope";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!tenantAdmin(admin)) return redirectTo("/");
  const form = await request.formData();
  const minVolume = Number(textField(form, "minVolume"));
  const bonus = Number(textField(form, "bonus"));
  const label = textField(form, "label");
  if (!Number.isFinite(minVolume) || !Number.isFinite(bonus) || !label) return redirectTo("/admin/bonuses");
  await sql(
    `insert into volume_bonus_tiers (owner_reseller_id, min_volume, bonus_mad, label, tenant_id)
     values (null, $1, $2, $3, $4)
     on conflict do nothing`,
    [minVolume, bonus, label, admin.tenantId],
  );
  return redirectTo("/admin/bonuses");
}
