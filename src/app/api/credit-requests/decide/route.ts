import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql, withTransaction } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { audit } from "@/lib/audit";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "reseller")) return redirectTo("/");
  const form = await request.formData();
  const id = textField(form, "id");
  const decision = textField(form, "decision") === "approved" ? "approved" : "rejected";
  const back = user.role === "admin" ? "/admin/demandes" : "/reseller/credits";
  const row = (
    await sql<{ id: string; reseller_id: string; amount: number; status: string; parent_reseller_id: string | null; tenant_id: string | null }>(
      `select c.id, c.reseller_id, c.amount, c.status, r.parent_reseller_id, r.tenant_id
       from credit_requests c join resellers r on r.id = c.reseller_id
       where c.id = $1`,
      [id],
    )
  )[0];
  if (!row || row.status !== "pending") return redirectTo(back);
  const allowed =
    (user.role === "admin" && !user.isPlatform && user.tenantId === row.tenant_id && row.parent_reseller_id == null) ||
    (user.role === "reseller" &&
      user.resellerId != null &&
      row.parent_reseller_id != null &&
      user.resellerId === row.parent_reseller_id &&
      user.tenantId === row.tenant_id);
  if (!allowed) return redirectTo("/");
  await withTransaction(async (q) => {
    await q(`update credit_requests set status = $1, decided_by = $2, decided_at = now() where id = $3 and status = 'pending'`, [
      decision,
      user.id,
      id,
    ]);
    if (decision !== "approved") return;
    if (row.parent_reseller_id) {
      const moved = await q(
        `update resellers set credit_balance = credit_balance - $1
         where id = $2 and credit_balance >= $1 returning id`,
        [row.amount, row.parent_reseller_id],
      );
      if (moved.length === 0) throw new Error("credits");
      await q(`insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)`, [
        row.parent_reseller_id,
        -row.amount,
        "Demande de crédits approuvée",
        user.id,
      ]);
    }
    await q("update resellers set credit_balance = credit_balance + $1 where id = $2", [row.amount, row.reseller_id]);
    await q(`insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)`, [
      row.reseller_id,
      row.amount,
      "Demande de crédits approuvée",
      user.id,
    ]);
  }).catch(() => undefined);
  await audit(user.id, "credit_decision", `Demande ${decision}`, "credit_request", id);
  return redirectTo(back);
}
