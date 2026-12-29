import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId || user.parentResellerId || !user.tenantId) return redirectTo("/");
  const form = await request.formData();
  const minVolume = Number(textField(form, "minVolume"));
  const bonus = Number(textField(form, "bonus"));
  const label = textField(form, "label");
  if (!Number.isFinite(minVolume) || !Number.isFinite(bonus) || !label) return redirectTo("/reseller/paiements");
  await sql(
    `insert into volume_bonus_tiers (owner_reseller_id, min_volume, bonus_mad, label, tenant_id)
     values ($1, $2, $3, $4, $5)
     on conflict do nothing`,
    [user.resellerId, minVolume, bonus, label, user.tenantId],
  );
  return redirectTo("/reseller/paiements");
}
