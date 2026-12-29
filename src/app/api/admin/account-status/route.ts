import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { getConnector } from "@/lib/connectors";
import { redirectTo, textField } from "@/lib/http";
import { audit } from "@/lib/audit";
import { tenantAdmin } from "@/lib/tenant-scope";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const admin = await getSessionUser();
  if (!tenantAdmin(admin)) return redirectTo("/connexion");
  const form = await request.formData();
  const id = textField(form, "id");
  const status = textField(form, "status") === "active" ? "active" : "suspended";
  const rows = await sql<{ server_line_id: string | null; expires_at: string }>(
    "select server_line_id, expires_at::text from subscriptions where id = $1 and tenant_id = $2",
    [id, admin.tenantId],
  );
  const row = rows[0];
  if (!row) return redirectTo("/admin/accounts");
  const next = status === "active" && new Date(row.expires_at) < new Date() ? "expired" : status;
  await sql("update subscriptions set status = $1 where id = $2 and tenant_id = $3", [next, id, admin.tenantId]);
  if (row.server_line_id) {
    await (await getConnector(admin.tenantId)).setLineEnabled(row.server_line_id, next === "active").catch(() => undefined);
  }
  await audit(admin.id, next === "active" ? "enable_line" : "disable_line", `Ligne ${next}`, "subscription", id);
  return redirectTo("/admin/accounts");
}
