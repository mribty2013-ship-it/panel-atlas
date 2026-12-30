import { sql } from "@/lib/db";
import { activeLineCount } from "@/lib/tenant";

export default async function PlatformHome() {
  const tenants = await sql<{
    id: string;
    name: string;
    slug: string;
    status: string;
    plan_code: string;
    line_limit: number;
    trial_ends_at: string | null;
  }>("select id, name, slug, status, plan_code, line_limit, trial_ends_at::text from tenants order by name");
  const plans = await sql<{ code: string; name_fr: string }>("select code, name_fr from saas_plans order by price_mad");
  const rows = [];
  for (const tenant of tenants) {
    rows.push({ ...tenant, lines: await activeLineCount(tenant.id) });
  }
  return (
    <>
      <h1>Locataires</h1>
      <form action="/api/plateforme/tenant" method="post">
        <input type="hidden" name="action" value="sample" />
        <button className="btn" type="submit">Voir les données d&apos;exemple</button>
      </form>
      <div className="grid">
        {rows.map((tenant) => (
          <article className="card" key={tenant.id}>
            <b>{tenant.name}</b>
            <p className="muted">{tenant.slug} · {tenant.status} · {tenant.plan_code}</p>
            <p>{tenant.lines} / {tenant.line_limit} lignes actives</p>
            {tenant.trial_ends_at ? <p className="muted">Essai jusqu&apos;au {tenant.trial_ends_at.slice(0, 10)}</p> : null}
            <form action="/api/plateforme/tenant" method="post" className="row">
              <input type="hidden" name="id" value={tenant.id} />
              <select name="plan" defaultValue={tenant.plan_code}>
                {plans.map((plan) => <option key={plan.code} value={plan.code}>{plan.name_fr}</option>)}
              </select>
              <button className="btn secondary" name="action" value="plan" type="submit">Offre</button>
              <button className="btn secondary" name="action" value="suspend" type="submit">Suspendre</button>
              <button className="btn" name="action" value="activate" type="submit">Activer</button>
            </form>
          </article>
        ))}
      </div>
    </>
  );
}
