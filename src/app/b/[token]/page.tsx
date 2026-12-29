import { sql } from "@/lib/db";
import { resellerBySignupToken } from "@/lib/ownership";
import { tenantById } from "@/lib/tenant";
import { classicLinesEnabled } from "@/lib/classic-lines";
import { PlayerInstall } from "@/components/player-install";
import { MacScanField } from "@/components/mac-scan-field";

export default async function PublicStore({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { token } = await params;
  const query = await searchParams;
  const reseller = await resellerBySignupToken(token);
  if (!reseller) {
    return <div className="login-page"><div className="card">Boutique indisponible.</div></div>;
  }
  const tenant = await tenantById(reseller.tenant_id);
  const classic = await classicLinesEnabled(reseller.tenant_id);
  const plans = await sql<{ id: string; name_fr: string; months: number }>(
    "select id, name_fr, months from plans where active = true order by sort_order",
  );
  return (
    <div className="login-page">
      <div className="card login-card">
        <h1>{tenant?.name ?? "Boutique"}</h1>
        <p className="muted">{reseller.name}</p>
        {query.error ? <p className="error">Renouvellement impossible. Vérifiez le MAC et la clé.</p> : null}
        {query.ok ? <p className="done">Appareil renouvelé.</p> : null}
        <PlayerInstall />
        <p><a className="btn" href={`/i/${token}`}>Envoyer mon MAC</a></p>
        <ul>
          {plans.map((plan) => <li key={plan.id}>{plan.name_fr}</li>)}
        </ul>
        <form action="/api/boutique/renew" method="post">
          <input type="hidden" name="token" value={token} />
          <MacScanField name="mac" />
          <label className="field">Clé appareil<input name="key" required /></label>
          <label className="field">Formule
            <select name="planId">{plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name_fr}</option>)}</select>
          </label>
          <button className="btn" type="submit">Renouveler l&apos;appareil</button>
        </form>
        {classic ? (
          <details style={{ marginTop: 16 }}>
            <summary>Option avancée</summary>
            <form action="/api/boutique/renew" method="post">
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="mode" value="classic" />
              <label className="field">Identifiant de ligne<input name="username" required /></label>
              <label className="field">Mot de passe de la ligne<input name="password" type="password" required /></label>
              <label className="field">Formule
                <select name="planId">{plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name_fr}</option>)}</select>
              </label>
              <button className="btn secondary" type="submit">Renouveler</button>
            </form>
          </details>
        ) : null}
      </div>
    </div>
  );
}
