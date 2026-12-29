import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql, withTransaction } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { audit } from "@/lib/audit";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId || user.parentResellerId) return redirectTo("/");
  const form = await request.formData();
  const id = textField(form, "id");
  const credits = Number(textField(form, "credits"));
  const child = await sql("select id from resellers where id = $1 and parent_reseller_id = $2", [id, user.resellerId]);
  if (!child.length || !Number.isFinite(credits) || credits <= 0) return redirectTo("/reseller/minis");
  const ok = await withTransaction(async (q) => {
    const moved = await q(
      `update resellers set credit_balance = credit_balance - $1 where id = $2 and credit_balance >= $1 returning id`,
      [credits, user.resellerId],
    );
    if (moved.length === 0) return false;
    await q("update resellers set credit_balance = credit_balance + $1 where id = $2", [credits, id]);
    await q(`insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)`, [
      user.resellerId,
      -credits,
      "Crédits donnés à un mini-grossiste",
      user.id,
    ]);
    await q(`insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)`, [
      id,
      credits,
      "Crédits reçus du grossiste",
      user.id,
    ]);
    return true;
  });
  if (ok) await audit(user.id, "credits", `Crédits transférés: ${credits}`, "reseller", id);
  return redirectTo(`/reseller/minis/${id}`);
}
