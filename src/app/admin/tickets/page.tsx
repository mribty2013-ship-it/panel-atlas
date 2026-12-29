import { sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { grossisteQuota } from "@/lib/tickets";

export default async function AdminTickets({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const user = await getSessionUser();
  const params = await searchParams;
  const tickets = await sql<{
    id: string;
    kind: string;
    status: string;
    reason: string;
    old_mac: string | null;
    new_mac: string | null;
    opener: string;
  }>(
    `select t.id, t.kind, t.status, t.reason, t.old_mac, t.new_mac, u.name as opener
     from tickets t join users u on u.id = t.opener_user_id
     where t.tenant_id = $1
     order by t.created_at desc
     limit 40`,
    [user!.tenantId],
  );
  const grossistes = await sql<{ id: string; name: string }>(
    `select r.id, u.name from resellers r join users u on u.id = r.user_id
     where r.tenant_id = $1 and r.parent_reseller_id is null order by u.name`,
    [user!.tenantId],
  );
  const quotas = await Promise.all(grossistes.map(async (row) => ({ ...row, ...(await grossisteQuota(row.id, user!.tenantId)) })));
  return (
    <>
      <h1>Tickets</h1>
      {params.error ? <p className="error">{params.error}</p> : null}
      {params.ok ? <p className="done">Décision enregistrée.</p> : null}
      <div className="grid">
        {quotas.map((row) => (
          <div key={row.id} className="card">
            <b>{row.name}</b>
            <p className="muted">Exceptions {row.used} / {row.quota} · {row.active} appareils actifs</p>
          </div>
        ))}
      </div>
      <div className="grid" style={{ marginTop: 12 }}>
        {tickets.map((ticket) => (
          <div key={ticket.id} className="card">
            <b>{ticket.opener} · {ticket.status}</b>
            <p className="muted">{ticket.kind} · {ticket.reason}</p>
            {ticket.old_mac ? <p className="muted">{ticket.old_mac}{ticket.new_mac ? ` → ${ticket.new_mac}` : ""}</p> : null}
            {ticket.status === "ouvert" || ticket.status === "escalade" ? (
              <form action="/api/tickets/decide" method="post" className="row">
                <input type="hidden" name="ticketId" value={ticket.id} />
                <input name="comment" placeholder="Commentaire" />
                <button className="btn" name="decision" value="approve" type="submit">Approuver</button>
                <button className="btn secondary" name="decision" value="reject" type="submit">Refuser</button>
              </form>
            ) : null}
          </div>
        ))}
      </div>
    </>
  );
}
