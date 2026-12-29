import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { ShareLink } from "@/components/share-link";

export default async function ResellerLinkPage() {
  const user = await getSessionUser();
  const { t } = await getDict();
  const row = (
    await sql<{ signup_token: string; signup_revoked: boolean }>(
      "select signup_token, signup_revoked from resellers where id = $1",
      [user!.resellerId],
    )
  )[0];
  return (
    <>
      <h1>{t.link}</h1>
      <div className="card">
        <p className="muted">Ce lien est privé. Le client installe IA Player, note son MAC, puis l&apos;envoie ici. Lui seul rattache ce MAC à votre compte.</p>
        {row?.signup_revoked ? <p className="error">Lien révoqué. Régénérez-en un pour rouvrir les inscriptions.</p> : null}
        {row && !row.signup_revoked ? <ShareLink path={`/i/${row.signup_token}`} label={t.copy} whatsapp={t.shareWhatsapp} /> : null}
        <form action="/api/reseller/link" method="post" className="row" style={{ marginTop: 12 }}>
          <button className="btn" name="action" value="rotate" type="submit">{t.regenerateLink}</button>
          <button className="btn secondary" name="action" value="revoke" type="submit">{t.revokeLink}</button>
        </form>
      </div>
    </>
  );
}
