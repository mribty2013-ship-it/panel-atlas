import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { withTransaction } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { tenantAdmin } from "@/lib/tenant-scope";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!tenantAdmin(admin)) return redirectTo("/");
  const form = await request.formData();
  const id = textField(form, "id");
  const decision = textField(form, "decision") === "granted" ? "granted" : "rejected";
  await withTransaction(async (q) => {
    const awards = await q<{
      id: string;
      reseller_id: string;
      qualified: boolean;
      status: string;
      reward_kind: string;
      reward_value: string;
    }>(
      `select a.id, a.reseller_id, a.qualified, a.status, r.reward_kind, r.reward_value::text
       from bonus_awards a
       join bonus_rules r on r.id = a.rule_id
       join resellers rs on rs.id = a.reseller_id
       where a.id = $1 and rs.tenant_id = $2`,
      [id, admin.tenantId],
    );
    const award = awards[0];
    if (!award || award.status !== "pending" || !award.qualified) return;
    await q(`update bonus_awards set status = $1, granted_at = now(), granted_by = $2 where id = $3`, [
      decision,
      admin.id,
      id,
    ]);
    if (decision === "granted" && award.reward_kind === "credits") {
      const credits = Math.round(Number(award.reward_value));
      await q("update resellers set credit_balance = credit_balance + $1 where id = $2", [credits, award.reseller_id]);
      await q("insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)", [
        award.reseller_id,
        credits,
        "Bonus crédits",
        admin.id,
      ]);
    }
  });
  return redirectTo("/admin/bonuses");
}
