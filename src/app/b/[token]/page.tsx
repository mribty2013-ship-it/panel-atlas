import { sql } from "@/lib/db";
import { resellerBySignupToken } from "@/lib/ownership";
import { tenantById } from "@/lib/tenant";

export default async function PublicStore({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const reseller = await resellerBySignupToken(token);
  if (!reseller) {
    return <div className="login-page"><div className="card">Boutique indisponible.</div></div>;
  }
  const tenant = await tenantById(reseller.tenant_id);
  const plans = await sql<{ id: string; name_fr: string; months: number }>(
    "select id, name_fr, months from plans where active = true order by sort_order",
  );
  return (
    <div className="login-page">
      <div className="card login-card">
        <h1>{tenant?.name ?? "Boutique"}</h1>
        <p className="muted">{reseller.name}</p>
        <ul>
          {plans.map((plan) => <li key={plan.id}>{plan.name_fr}</li>)}
        </ul>
        <p><a className="btn" href={`/i/${token}`}>Essai ou inscription</a></p>
        <form action="/api/boutique/renew" method="post">
          <input type="hidden" name="token" value={token} />
          <label className="field">Identifiant de ligne<input name="username" required /></label>
          <label className="field">Mot de passe de la ligne<input name="password" type="password" required /></label>
          <label className="field">Formule
            <select name="planId">{plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name_fr}</option>)}</select>
          </label>
          <button className="btn" type="submit">Renouveler</button>
        </form>
      </div>
    </div>
  );
}
