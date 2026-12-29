import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { audit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { tenantAdmin } from "@/lib/tenant-scope";
import { readTenantSetting, writeTenantSetting } from "@/lib/tenant-settings";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!tenantAdmin(admin)) return redirectTo("/");
  const form = await request.formData();
  const enabled = textField(form, "macTransferEnabled") === "1";
  const previous = (await readTenantSetting(admin.tenantId, "mac_transfer_enabled")) === "1";
  await writeTenantSetting(admin.tenantId, "mac_transfer_enabled", enabled ? "1" : "0");
  if (previous !== enabled) {
    await audit(
      admin.id,
      "mac_transfer_toggle",
      enabled ? "Transfert de MAC activé" : "Transfert de MAC désactivé",
      "tenant",
      admin.tenantId,
    );
  }

  const numbers: [string, string, number][] = [
    ["mac_transfer_yearly_limit", textField(form, "yearlyLimit"), 1],
    ["mac_transfer_cooldown_hours", textField(form, "cooldownHours"), 0],
    ["mac_exception_per_1000", textField(form, "exceptionPerThousand"), 0],
  ];
  for (const [key, raw, min] of numbers) {
    if (!/^\d+$/.test(raw)) continue;
    const value = Math.max(min, Number(raw));
    const before = await readTenantSetting(admin.tenantId, key);
    await writeTenantSetting(admin.tenantId, key, String(value));
    if (before !== String(value)) {
      await audit(admin.id, "mac_transfer_rule", `${key}=${value}`, "tenant", admin.tenantId);
    }
  }

  const grossistes = await sql<{ id: string; name: string }>(
    `select r.id, u.name
     from resellers r join users u on u.id = r.user_id
     where r.tenant_id = $1 and r.parent_reseller_id is null`,
    [admin.tenantId],
  );
  for (const grossiste of grossistes) {
    const mode = textField(form, `grossiste-${grossiste.id}`);
    const current = (
      await sql<{ enabled: boolean }>("select enabled from mac_transfer_grossiste where reseller_id = $1", [grossiste.id])
    )[0];
    if (mode === "inherit" || mode === "") {
      if (current) {
        await sql("delete from mac_transfer_grossiste where reseller_id = $1", [grossiste.id]);
        await audit(admin.id, "mac_transfer_toggle", `Transfert de MAC : ${grossiste.name} suit le réglage du panneau`, "reseller", grossiste.id);
      }
      continue;
    }
    const on = mode === "on";
    if (!current || current.enabled !== on) {
      await sql(
        `insert into mac_transfer_grossiste (reseller_id, enabled, updated_at)
         values ($1, $2, now())
         on conflict (reseller_id) do update set enabled = excluded.enabled, updated_at = now()`,
        [grossiste.id, on],
      );
      await audit(
        admin.id,
        "mac_transfer_toggle",
        on ? `Transfert de MAC activé pour ${grossiste.name}` : `Transfert de MAC désactivé pour ${grossiste.name}`,
        "reseller",
        grossiste.id,
      );
    }
  }
  return redirectTo("/admin/settings");
}
