import { cookies } from "next/headers";
import { homeFor, startSession } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/csrf";
import { sql } from "@/lib/db";
import { redirectTo, textField } from "@/lib/http";
import { verifyTotp } from "@/lib/totp";

const MAX_ATTEMPTS = 5;

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const jar = await cookies();
  const challenge = jar.get("panel_2fa")?.value;
  if (!challenge) return redirectTo("/?error=1");
  const rows = await sql<{
    user_id: string;
    totp_secret: string | null;
    role: "admin" | "reseller" | "customer";
    attempts: number;
  }>(
    `select c.user_id, c.attempts, u.totp_secret, u.role
     from login_challenges c join users u on u.id = c.user_id
     where c.id = $1 and c.expires_at > now() and u.totp_enabled = true`,
    [challenge],
  );
  const row = rows[0];
  const code = textField(await request.formData(), "code");
  if (!row?.totp_secret || !verifyTotp(row.totp_secret, code)) {
    if (row) {
      const attempts = row.attempts + 1;
      if (attempts >= MAX_ATTEMPTS) {
        await sql("delete from login_challenges where id = $1", [challenge]);
        jar.delete("panel_2fa");
        return redirectTo("/connexion?error=1");
      }
      await sql("update login_challenges set attempts = $1 where id = $2", [attempts, challenge]);
    }
    return redirectTo("/login/2fa?error=1");
  }
  await sql("delete from login_challenges where id = $1", [challenge]);
  jar.delete("panel_2fa");
  const user = await startSession(row.user_id);
  if (!user) return redirectTo("/?error=1");
  return redirectTo(homeFor(user.role, user.isPlatform));
}
