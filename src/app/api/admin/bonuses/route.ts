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
  const kind = textField(form, "kind") === "active_rate" ? "active_rate" : "volume";
  const reward = textField(form, "rewardKind");
  const rewardKind = reward === "percent" || reward === "fixed_mad" ? reward : "credits";
  await sql(
    `insert into bonus_rules (name, kind, threshold, reward_kind, reward_value, tenant_id) values ($1, $2, $3, $4, $5, $6)`,
    [textField(form, "name"), kind, Number(textField(form, "threshold")), rewardKind, Number(textField(form, "rewardValue")), admin.tenantId],
  );
  return redirectTo("/admin/bonuses");
}
