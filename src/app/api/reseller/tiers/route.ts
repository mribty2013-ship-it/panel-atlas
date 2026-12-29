import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId || user.parentResellerId) return redirectTo("/");
  const form = await request.formData();
  const resellerId = textField(form, "resellerId");
  const child = await sql("select id from resellers where id = $1 and parent_reseller_id = $2", [resellerId, user.resellerId]);
  if (!child.length) return redirectTo("/reseller/minis");
  const minVolume = Number(textField(form, "minVolume"));
  const unitPrice = Number(textField(form, "unitPrice"));
  const label = textField(form, "label");
  if (!Number.isFinite(minVolume) || !Number.isFinite(unitPrice) || !label) return redirectTo(`/reseller/minis/${resellerId}`);
  await sql(
    `insert into downline_tiers (parent_reseller_id, reseller_id, min_volume, unit_price_mad, label)
     values ($1, $2, $3, $4, $5)
     on conflict do nothing`,
    [user.resellerId, resellerId, minVolume, unitPrice, label],
  );
  return redirectTo(`/reseller/minis/${resellerId}`);
}
