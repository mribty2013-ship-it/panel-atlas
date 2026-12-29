import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { audit } from "@/lib/audit";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId || user.parentResellerId) return redirectTo("/");
  const form = await request.formData();
  const resellerId = textField(form, "resellerId");
  const amount = Number(textField(form, "amount"));
  const paidAt = textField(form, "paidAt");
  const child = await sql("select id from resellers where id = $1 and parent_reseller_id = $2", [resellerId, user.resellerId]);
  if (!child.length || !Number.isFinite(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) {
    return redirectTo("/reseller/paiements");
  }
  await sql(
    `insert into payments (reseller_id, amount_mad, paid_at, method, note, recorded_by)
     values ($1, $2, $3, $4, $5, $6)`,
    [resellerId, amount, paidAt, textField(form, "method"), textField(form, "note"), user.id],
  );
  await audit(user.id, "payment", `Paiement enregistré ${amount}`, "reseller", resellerId);
  return redirectTo("/reseller/paiements");
}
