import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";

export default async function CreditRequestsPage() {
  const user = await getSessionUser();
  const { t } = await getDict();
  const mine = await sql<{ id: string; amount: number; method: string | null; status: string; created_at: string }>(
    `select id, amount, method, status, created_at::text from credit_requests
     where reseller_id = $1 order by created_at desc limit 20`,
    [user!.resellerId],
  );
  const incoming = user!.parentResellerId
    ? []
    : await sql<{ id: string; name: string; amount: number; method: string | null; status: string; has_receipt: boolean }>(
        `select c.id, u.name, c.amount, c.method, c.status, (c.receipt_bytes is not null) as has_receipt
         from credit_requests c
         join resellers r on r.id = c.reseller_id
         join users u on u.id = r.user_id
         where r.parent_reseller_id = $1 and r.tenant_id = $2
         order by c.created_at desc limit 30`,
        [user!.resellerId, user!.tenantId],
      );
  const pendingPays = user!.parentResellerId
    ? []
    : await sql<{ id: string; name: string; credits: number | null; amount_mad: string; method: string }>(
        `select o.id, u.name, o.credits, o.amount_mad::text, o.method
         from payment_orders o
         join resellers r on r.id = o.reseller_id
         join users u on u.id = r.user_id
         where r.parent_reseller_id = $1 and o.tenant_id = $2 and o.status = 'pending'
         order by o.created_at desc limit 20`,
        [user!.resellerId, user!.tenantId],
      );
  return (
    <>
      <h1>{t.creditRequests}</h1>
      <form className="card" action="/api/credit-requests" method="post" encType="multipart/form-data">
        <label className="field">{t.amount}<input name="amount" type="number" min={1} required /></label>
        <label className="field">{t.method}<input name="method" placeholder="virement / espèces" /></label>
        <label className="field">{t.note}<input name="note" /></label>
        <label className="field">{t.receipt}<input name="receipt" type="file" accept="image/jpeg,image/png,image/webp" /></label>
        <button className="btn" type="submit">{t.requestCredits}</button>
      </form>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{t.statement}</h2>
        <ul>
          {mine.map((row) => (
            <li key={row.id}>{row.created_at.slice(0, 10)} · {row.amount} · {row.status === "approved" ? t.granted : row.status === "rejected" ? t.rejected : t.pendingStatus}</li>
          ))}
        </ul>
      </div>
      {pendingPays.length > 0 ? (
        <div className="card" style={{ marginTop: 12 }}>
          <h2>Paiements en attente</h2>
          {pendingPays.map((order) => (
            <form key={order.id} action="/api/admin/payment-orders" method="post" className="row">
              <input type="hidden" name="id" value={order.id} />
              <span>{order.name} · {order.credits} crédits · {order.amount_mad} DH · {order.method}</span>
              <button className="btn" name="decision" value="approved" type="submit">Confirmer</button>
              <button className="btn secondary" name="decision" value="rejected" type="submit">Refuser</button>
            </form>
          ))}
        </div>
      ) : null}
      {incoming.length > 0 ? (
        <div className="card" style={{ marginTop: 12 }}>
          <h2>{t.minis}</h2>
          {incoming.map((row) => (
            <div key={row.id} className="row" style={{ marginBottom: 8 }}>
              <span>{row.name} · {row.amount} · {row.status === "approved" ? t.granted : row.status === "rejected" ? t.rejected : t.pendingStatus}</span>
              {row.has_receipt ? <a href={`/api/credit-requests/${row.id}/receipt`}>{t.receipt}</a> : null}
              {row.status === "pending" ? (
                <>
                  <form action="/api/credit-requests/decide" method="post">
                    <input type="hidden" name="id" value={row.id} />
                    <input type="hidden" name="decision" value="approved" />
                    <button className="btn" type="submit">{t.approve}</button>
                  </form>
                  <form action="/api/credit-requests/decide" method="post">
                    <input type="hidden" name="id" value={row.id} />
                    <input type="hidden" name="decision" value="rejected" />
                    <button className="btn secondary" type="submit">{t.reject}</button>
                  </form>
                </>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
