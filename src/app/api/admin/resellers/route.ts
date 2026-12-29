import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql, withTransaction } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { hashPassword } from "@/lib/password";
import { newResellerCode } from "@/lib/sales";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!admin || admin.role !== "admin" || admin.isPlatform || !admin.tenantId) return redirectTo("/connexion");
  const form = await request.formData();
  const login = textField(form, "login").toLowerCase();
  const password = textField(form, "password");
  const name = textField(form, "name");
  const credits = Math.max(0, Number(textField(form, "credits") || 0));
  const parentId = textField(form, "parentId") || null;
  if (parentId) {
    const parent = await sql<{ parent_reseller_id: string | null }>(
      "select parent_reseller_id from resellers where id = $1 and tenant_id = $2",
      [parentId, admin.tenantId],
    );
    if (!parent[0] || parent[0].parent_reseller_id) return redirectTo("/admin/resellers/new?error=1");
  }
  if (!/^[a-z0-9._-]{3,32}$/.test(login) || password.length < 8 || !name) {
    return redirectTo("/admin/resellers/new?error=1");
  }
  const exists = await sql("select id from users where login = $1", [login]);
  if (exists.length > 0) return redirectTo("/admin/resellers/new?error=login");
  const id = await withTransaction(async (q) => {
    if (parentId && credits > 0) {
      const moved = await q(
        `update resellers set credit_balance = credit_balance - $1 where id = $2 and credit_balance >= $1 returning id`,
        [credits, parentId],
      );
      if (moved.length === 0) throw new Error("credits");
      await q(`insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)`, [
        parentId,
        -credits,
        "Crédits donnés à un mini-grossiste",
        admin.id,
      ]);
    }
    const users = await q<{ id: string }>(
      `insert into users (login, password_hash, role, name, phone, tenant_id) values ($1, $2, 'reseller', $3, $4, $5) returning id`,
      [login, hashPassword(password), name, textField(form, "phone"), admin.tenantId],
    );
    const resellers = await q<{ id: string }>(
      `insert into resellers (user_id, parent_reseller_id, code, city, credit_balance, level, tenant_id)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [users[0].id, parentId, newResellerCode(name), textField(form, "city"), credits, parentId ? "mini" : "grossiste", admin.tenantId],
    );
    if (credits > 0) {
      await q(`insert into credit_ledger (reseller_id, delta, reason, created_by) values ($1, $2, $3, $4)`, [
        resellers[0].id,
        credits,
        parentId ? "Crédits reçus du grossiste" : "Crédits initiaux",
        admin.id,
      ]);
    }
    return resellers[0].id;
  }).catch(() => null);
  if (!id) return redirectTo("/admin/resellers/new?error=1");
  return redirectTo(`/admin/resellers/${id}`);
}
