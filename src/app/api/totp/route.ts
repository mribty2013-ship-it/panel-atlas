import { getSessionUser } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { verifyTotp } from "@/lib/totp";
import { audit } from "@/lib/audit";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && (user.role !== "reseller" || user.parentResellerId))) return redirectTo("/");
  const code = textField(await request.formData(), "code");
  const row = (await sql<{ totp_secret: string | null }>("select totp_secret from users where id = $1", [user.id]))[0];
  const back = user.role === "admin" ? "/admin/securite" : "/reseller/securite";
  if (!row?.totp_secret || !verifyTotp(row.totp_secret, code)) return redirectTo(back);
  await sql("update users set totp_enabled = true where id = $1", [user.id]);
  await audit(user.id, "totp", "Double authentification activée", "user", user.id);
  return redirectTo(back);
}
