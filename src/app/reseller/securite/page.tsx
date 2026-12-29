import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { newTotpSecret, totpUri } from "@/lib/totp";

export default async function ResellerSecurity() {
  const user = await getSessionUser();
  if (user?.parentResellerId) redirect("/reseller");
  const { t } = await getDict();
  const row = (await sql<{ totp_enabled: boolean; totp_secret: string | null }>(
    "select totp_enabled, totp_secret from users where id = $1",
    [user!.id],
  ))[0];
  let secret = row?.totp_secret ?? null;
  if (!row?.totp_enabled && !secret) {
    secret = newTotpSecret();
    await sql("update users set totp_secret = $1 where id = $2 and totp_enabled = false", [secret, user!.id]);
  }
  return (
    <>
      <h1>{t.security}</h1>
      <div className="card">
        {row?.totp_enabled ? <p>{t.enableTotp}</p> : (
          <>
            <p className="muted">{secret}</p>
            <p className="muted">{secret ? totpUri(user!.login, secret) : ""}</p>
            <form action="/api/totp" method="post">
              <label className="field">{t.totp}<input name="code" required /></label>
              <button className="btn" type="submit">{t.enableTotp}</button>
            </form>
          </>
        )}
      </div>
    </>
  );
}
