import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { withTransaction } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { audit } from "@/lib/audit";
import { sql } from "@/lib/db";
import { resellerInTenant, tenantAdmin } from "@/lib/tenant-scope";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!tenantAdmin(admin)) return redirectTo("/");
  const form = await request.formData();
  const id = textField(form, "id");
  const credits = Number(textField(form, "credits"));
  if (!id || !Number.isFinite(credits) || credits === 0) return redirectTo("/admin/resellers");
  if (!(await resellerInTenant(id, admin.tenantId))) return redirectTo("/admin/resellers");
  const target = await sql<{ parent_reseller_id: string | null }>(
    "select parent_reseller_id from resellers where id = $1 and tenant_id = $2",
    [id, admin.tenantId],
  );
  if (target[0]?.parent_reseller_id) return redirectTo(`/admin/resellers/${id}`);
  await withTransaction(async (q) => {
    await q("update resellers set credit_balance = credit_balance + $1 where id = $2 and tenant_id = $3", [credits, id, admin.tenantId]);
    await q("insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)", [
      id,
      credits,
      "Ajustement admin",
      admin.id,
    ]);
  });
  await audit(admin.id, "credits", `Crédits admin ${credits}`, "reseller", id);
  return redirectTo(`/admin/resellers/${id}`);
}
