import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { transferWindow } from "@/lib/mac-transfer";
import { macTransferEnabled } from "@/lib/mac-access";

export default async function ResellerTransfers({ searchParams }: { searchParams: Promise<{ mac?: string }> }) {
  const user = await getSessionUser();
  if (!(await macTransferEnabled(user!.tenantId, user!.resellerId))) {
    return <p className="muted">Le transfert de MAC est désactivé.</p>;
  }
  const mac = (await searchParams).mac;
  const scope = user!.parentResellerId
    ? "s.reseller_id = $1"
    : "(s.reseller_id = $1 or s.reseller_id in (select id from resellers where parent_reseller_id = $1))";
  const requests = await sql<{
    id: string;
    customer_name: string;
    new_mac: string;
    device_mac: string | null;
    subscription_id: string;
    tenant_id: string | null;
  }>(
    `select q.id, s.customer_name, q.new_mac, s.device_mac, s.id as subscription_id, s.tenant_id
     from mac_transfer_requests q
     join subscriptions s on s.id = q.subscription_id
     where q.status = 'pending' and ${scope}
     order by q.created_at`,
    [user!.resellerId],
  );
  const history = await sql<{ customer_name: string; old_mac: string | null; new_mac: string; remaining_seconds: number; created_at: string }>(
    `select s.customer_name, t.old_mac, t.new_mac, t.remaining_seconds, t.created_at::text
     from mac_transfers t
     join subscriptions s on s.id = t.subscription_id
     where ${scope}
     order by t.created_at desc
     limit 30`,
    [user!.resellerId],
  );
  const windows = await Promise.all(requests.map((row) => transferWindow(row.subscription_id, row.tenant_id)));
  return (
    <>
      <h1>Transferts MAC</h1>
      {mac && mac !== "ok" ? <p className="error">{mac}</p> : null}
      {mac === "ok" ? <p className="done">Transfert effectué. Le temps restant est conservé.</p> : null}
      <div className="grid">
        {requests.length === 0 ? <p className="muted">Aucune demande en attente.</p> : null}
        {requests.map((row, index) => {
          const window = windows[index];
          return (
            <div key={row.id} className="card">
              <b>{row.customer_name}</b>
              <p className="muted">{row.device_mac ?? "sans MAC"} → {row.new_mac}</p>
              {window.blocked ? <p className="error">{window.message}</p> : null}
              <div className="row">
                {window.blocked ? (
                  <button className="btn secondary" type="button" disabled>Transférer vers un nouveau MAC</button>
                ) : (
                  <form action="/api/mac-transfer/decide" method="post">
                    <input type="hidden" name="requestId" value={row.id} />
                    <input type="hidden" name="decision" value="approve" />
                    <button className="btn" type="submit">Accepter</button>
                  </form>
                )}
                <form action="/api/mac-transfer/decide" method="post">
                  <input type="hidden" name="requestId" value={row.id} />
                  <input type="hidden" name="decision" value="reject" />
                  <button className="btn secondary" type="submit">Refuser</button>
                </form>
              </div>
            </div>
          );
        })}
      </div>
      <h2 style={{ marginTop: 18 }}>Historique</h2>
      <div className="grid">
        {history.map((row) => (
          <div key={`${row.customer_name}-${row.created_at}`} className="card">
            <b>{row.customer_name}</b>
            <p className="muted">{row.old_mac ?? "—"} → {row.new_mac}</p>
            <p className="muted">{Math.floor(row.remaining_seconds / 86400)} j {Math.floor((row.remaining_seconds % 86400) / 3600)} h déplacées · {row.created_at.slice(0, 16).replace("T", " ")}</p>
          </div>
        ))}
      </div>
    </>
  );
}
