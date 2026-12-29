import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";

export default async function ProtectedClients() {
  const user = await getSessionUser();
  const { t } = await getDict();
  const flags = await sql<{
    id: string;
    match_kind: string;
    created_at: string;
    owner: string;
    attempted: string;
    customer: string | null;
  }>(
    `select f.id, f.match_kind, f.created_at::text, ou.name as owner, au.name as attempted, s.customer_name as customer
     from ownership_flags f
     join resellers o on o.id = f.owner_reseller_id
     join users ou on ou.id = o.user_id
     join resellers a on a.id = f.attempted_reseller_id
     join users au on au.id = a.user_id
     left join subscriptions s on s.id = f.subscription_id
     where ($1::uuid is null or f.tenant_id = $1)
     order by f.created_at desc
     limit 40`,
    [user?.tenantId],
  );
  const lines = await sql<{ id: string; customer_name: string; reseller: string }>(
    `select s.id, s.customer_name, u.name as reseller
     from subscriptions s join resellers r on r.id = s.reseller_id join users u on u.id = r.user_id
     where s.tenant_id = $1
     order by s.created_at desc limit 20`,
    [user?.tenantId],
  );
  const sellers = await sql<{ id: string; name: string }>(
    `select r.id, u.name from resellers r join users u on u.id = r.user_id where r.tenant_id = $1 order by u.name`,
    [user?.tenantId],
  );
  return (
    <>
      <h1>{t.protectedClients}</h1>
      <p className="muted">Chaque client reste lié au vendeur qui l&apos;a créé. Seul le propriétaire peut le transférer.</p>
      <div className="card">
        <h2>Tentatives bloquées</h2>
        {flags.length === 0 ? <p className="muted">{t.none}</p> : null}
        <ul>
          {flags.map((flag) => (
            <li key={flag.id}>
              {flag.created_at.slice(0, 16).replace("T", " ")} · {flag.customer ?? "client"} · {flag.match_kind} · {flag.attempted} → {flag.owner}
            </li>
          ))}
        </ul>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{t.transfer}</h2>
        {lines.map((line) => (
          <form key={line.id} action="/api/transfer" method="post" className="row" style={{ marginBottom: 8 }}>
            <input type="hidden" name="subscriptionId" value={line.id} />
            <span>{line.customer_name} · {line.reseller}</span>
            <select name="targetResellerId" required>
              {sellers.map((seller) => (
                <option key={seller.id} value={seller.id}>{seller.name}</option>
              ))}
            </select>
            <button className="btn secondary" type="submit">{t.transfer}</button>
          </form>
        ))}
      </div>
    </>
  );
}
