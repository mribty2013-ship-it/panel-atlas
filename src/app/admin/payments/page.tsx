import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { currentPeriod, formatInt, formatMad } from "@/lib/period";
import { collectionRows } from "@/lib/collections";
import { getSessionUser } from "@/lib/auth";

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ tri?: string }> }) {
  const { t, locale } = await getDict();
  const sort = (await searchParams).tri ?? "owed";
  const user = await getSessionUser();
  const rows = await collectionRows({ parentId: null, tenantId: user?.tenantId, sort });
  const resellers = await sql<{ id: string; name: string }>(
    `select r.id, u.name from resellers r join users u on u.id = r.user_id
     where r.parent_reseller_id is null and r.tenant_id = $1 order by u.name`,
    [user?.tenantId],
  );
  const pending = await sql<{ id: string; name: string; credits: number | null; amount_mad: string; method: string }>(
    `select o.id, u.name, o.credits, o.amount_mad::text, o.method
     from payment_orders o
     join resellers r on r.id = o.reseller_id
     join users u on u.id = r.user_id
     where o.tenant_id = $1 and o.status = 'pending'
     order by o.created_at desc limit 20`,
    [user?.tenantId],
  );
  const label = { paid: t.paidStatus, due: t.dueStatus, late: t.lateStatus };
  return (
    <>
      <h1>{t.payments}</h1>
      <p className="muted">{currentPeriod()}</p>
      <div className="row">
        <a className="btn secondary" href="/admin/payments?tri=volume">{t.sortVolume}</a>
        <a className="btn secondary" href="/admin/payments?tri=owed">{t.sortOwed}</a>
        <a className="btn secondary" href="/admin/payments?tri=status">{t.sortStatus}</a>
      </div>
      <div className="card table-wrap" style={{ marginTop: 12 }}>
        <table>
          <thead>
            <tr>
              <th>{t.grossiste}</th>
              <th>{t.status}</th>
              <th>{t.sold}</th>
              <th>{t.dueMonth}</th>
              <th>{t.paid}</th>
              <th>{t.remainingMonth}</th>
              <th>{t.owedTotal}</th>
              <th>{t.dueDate}</th>
              <th>{t.bonusGive}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>
                  <span className={row.status === "paid" ? "pill" : row.status === "late" ? "pill bad" : "pill warn"}>
                    {label[row.status]}
                  </span>
                </td>
                <td>{formatInt(row.sales, locale)}</td>
                <td>{formatMad(row.dueMonth, locale)}</td>
                <td>{formatMad(row.paid, locale)}</td>
                <td>{formatMad(row.remaining, locale)}</td>
                <td>{formatMad(row.owed, locale)}</td>
                <td>{row.dueDate}</td>
                <td>
                  {formatMad(row.bonus, locale)}
                  <div className="muted">{row.bonusLabel}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pending.length > 0 ? (
        <div className="card" style={{ marginTop: 12 }}>
          <h2>Paiements en attente</h2>
          {pending.map((order) => (
            <form key={order.id} action="/api/admin/payment-orders" method="post" className="row">
              <input type="hidden" name="id" value={order.id} />
              <span>{order.name} · {order.credits} crédits · {order.amount_mad} DH · {order.method}</span>
              <button className="btn" name="decision" value="approved" type="submit">Confirmer</button>
              <button className="btn secondary" name="decision" value="rejected" type="submit">Refuser</button>
            </form>
          ))}
        </div>
      ) : null}
      <form className="card" style={{ marginTop: 12 }} action="/api/admin/payments" method="post">
        <h2>{t.recordPayment}</h2>
        <label className="field">
          {t.grossiste}
          <select name="resellerId" required>
            {resellers.map((reseller) => (
              <option key={reseller.id} value={reseller.id}>
                {reseller.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {t.amount}
          <input name="amount" type="number" step="0.01" min="0.01" required />
        </label>
        <label className="field">
          {t.payDate}
          <input name="paidAt" type="date" required />
        </label>
        <label className="field">
          {t.method}
          <input name="method" />
        </label>
        <label className="field">
          {t.note}
          <input name="note" />
        </label>
        <button className="btn" type="submit">
          {t.recordPayment}
        </button>
      </form>
    </>
  );
}
