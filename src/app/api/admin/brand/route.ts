import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { tenantAdmin } from "@/lib/tenant-scope";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!tenantAdmin(user)) return redirectTo("/connexion");
  const form = await request.formData();
  const domain = textField(form, "domain").toLowerCase();
  await sql(
    `update tenants set name = $1, logo_url = $2, color_primary = $3, color_accent = $4, custom_domain = $5 where id = $6`,
    [
      textField(form, "name"),
      textField(form, "logo") || null,
      textField(form, "primary") || "#0f6e56",
      textField(form, "accent") || "#c4a574",
      domain || null,
      user.tenantId,
    ],
  );
  return redirectTo("/admin/marque");
}
