import { getSessionUser, startSession } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { audit } from "@/lib/audit";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user?.isPlatform) return redirectTo("/connexion");
  const form = await request.formData();
  const id = textField(form, "id");
  const action = textField(form, "action");
  if (action === "sample") {
    const admin = (
      await sql<{ id: string }>(
        "select id from users where login = 'admin' and role = 'admin' and is_platform = false and status = 'active'",
      )
    )[0];
    if (!admin) return redirectTo("/plateforme");
    await startSession(admin.id);
    await audit(user.id, "tenant", "Ouverture des données d'exemple", "user", admin.id);
    return redirectTo("/admin");
  }
  if (action === "suspend") await sql("update tenants set status = 'suspended' where id = $1", [id]);
  else if (action === "activate") await sql("update tenants set status = 'active', paid_until = (timezone('Africa/Casablanca', now()))::date + 30 where id = $1", [id]);
  else if (action === "plan") {
    const plan = textField(form, "plan");
    const row = (await sql<{ line_limit: number }>("select line_limit from saas_plans where code = $1", [plan]))[0];
    if (row) await sql("update tenants set plan_code = $1, line_limit = $2 where id = $3", [plan, row.line_limit, id]);
  }
  await audit(user.id, "tenant", `Locataire ${action}`, "tenant", id);
  return redirectTo("/plateforme");
}
