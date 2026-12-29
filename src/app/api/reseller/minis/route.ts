import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql, withTransaction } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { hashPassword } from "@/lib/password";
import { newResellerCode } from "@/lib/sales";
import { audit } from "@/lib/audit";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.resellerId || user.parentResellerId) return redirectTo("/");
  const form = await request.formData();
  const login = textField(form, "login").toLowerCase();
  const password = textField(form, "password");
  const name = textField(form, "name");
  const credits = Math.max(0, Number(textField(form, "credits") || 0));
  if (!/^[a-z0-9._-]{3,32}$/.test(login) || password.length < 8 || !name) return redirectTo("/reseller/minis/new");
  const exists = await sql("select id from users where login = $1", [login]);
  if (exists.length > 0) return redirectTo("/reseller/minis/new");
  const id = await withTransaction(async (q) => {
    if (credits > 0) {
      const moved = await q(
        `update resellers set credit_balance = credit_balance - $1
         where id = $2 and credit_balance >= $1 returning id`,
        [credits, user.resellerId],
      );
      if (moved.length === 0) throw new Error("credits");
    }
    const users = await q<{ id: string }>(
      `insert into users (login, password_hash, role, name, phone, tenant_id) values ($1, $2, 'reseller', $3, $4, $5) returning id`,
      [login, hashPassword(password), name, textField(form, "phone"), user.tenantId],
    );
    const resellers = await q<{ id: string }>(
      `insert into resellers (user_id, parent_reseller_id, code, city, credit_balance, level, tenant_id)
       values ($1, $2, $3, $4, $5, 'mini', $6) returning id`,
      [users[0].id, user.resellerId, newResellerCode(name), textField(form, "city"), credits, user.tenantId],
    );
    if (credits > 0) {
      await q(`insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)`, [
        user.resellerId,
        -credits,
        "Crédits donnés à un mini-grossiste",
        user.id,
      ]);
      await q(`insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)`, [
        resellers[0].id,
        credits,
        "Crédits reçus du grossiste",
        user.id,
      ]);
    }
    return resellers[0].id;
  }).catch(() => null);
  if (!id) return redirectTo("/reseller/minis/new");
  await audit(user.id, "create_mini", `Mini-grossiste créé ${name}`, "reseller", id);
  return redirectTo(`/reseller/minis/${id}`);
}
