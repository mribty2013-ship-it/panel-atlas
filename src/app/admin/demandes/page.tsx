import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export default async function AdminRequests() {
  const user = await getSessionUser();
  const { t } = await getDict();
  const rows = await sql<{ id: string; name: string; amount: number; method: string | null; note: string | null; status: string; has_receipt: boolean }>(
    `select c.id, u.name, c.amount, c.method, c.note, c.status, (c.receipt_bytes is not null) as has_receipt
     from credit_requests c
     join resellers r on r.id = c.reseller_id
     join users u on u.id = r.user_id
     where r.parent_reseller_id is null and r.tenant_id = $1
     order by c.created_at desc limit 40`,
    [user?.tenantId],
  );
  return (
    <>
      <h1>{t.creditRequests}</h1>
      <div className="card">
        {rows.map((row) => (
          <div key={row.id} className="row" style={{ marginBottom: 10 }}>
            <span>{row.name} · {row.amount} · {row.method} · {row.status === "approved" ? t.approve : row.status === "rejected" ? t.rejected : t.pendingStatus}</span>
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
    </>
  );
}
