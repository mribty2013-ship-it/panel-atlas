import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { grossisteQuota } from "@/lib/tickets";
import { MacScanField } from "@/components/mac-scan-field";

export default async function ResellerTickets({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const user = await getSessionUser();
  const params = await searchParams;
  const grossiste = !user!.parentResellerId;
  const quota = grossiste ? await grossisteQuota(user!.resellerId!, user!.tenantId) : null;
  const inbox = grossiste
    ? await sql<{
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
         where t.assignee_reseller_id = $1 and t.status = 'ouvert'
         order by t.created_at`,
        [user!.resellerId],
      )
    : [];
  const mine = await sql<{ id: string; kind: string; status: string; reason: string; created_at: string; old_mac: string | null }>(
    `select id, kind, status, reason, created_at::text, old_mac
     from tickets where opener_user_id = $1 order by created_at desc limit 20`,
    [user!.id],
  );
  return (
    <>
      <h1>Tickets</h1>
      {params.error ? <p className="error">{params.error}</p> : null}
      {params.ok ? <p className="done">Demande enregistrée.</p> : null}
      {quota ? (
        <p className="muted">
          Quota d&apos;exceptions ce mois : {quota.used} / {quota.quota} ({quota.active} appareils actifs).
          {quota.quota === 0 ? " Aucune permission d'exception." : ""}
        </p>
      ) : (
        <p className="muted">Vos demandes montent vers votre grossiste.</p>
      )}
      <form className="card" action="/api/tickets" method="post">
        <h2>Nouvelle demande</h2>
        <label className="field">
          Type
          <select name="kind" defaultValue="problem">
            <option value="problem">Problème</option>
            <option value="credit">Crédits</option>
          </select>
        </label>
        <MacScanField name="mac" />
        <label className="field">Motif<input name="reason" required minLength={8} /></label>
        <button className="btn" type="submit">Envoyer</button>
      </form>
      <h2 style={{ marginTop: 16 }}>À traiter</h2>
      <div className="grid">
        {inbox.map((ticket) => (
          <div key={ticket.id} className="card">
            <b>{ticket.opener}</b>
            <p className="muted">{ticket.kind} · {ticket.reason}</p>
            {ticket.old_mac ? <p className="muted">{ticket.old_mac}{ticket.new_mac ? ` → ${ticket.new_mac}` : ""}</p> : null}
            <form action="/api/tickets/decide" method="post" className="row">
              <input type="hidden" name="ticketId" value={ticket.id} />
              <input name="comment" placeholder="Commentaire" />
              <button className="btn" name="decision" value="approve" type="submit">Approuver</button>
              <button className="btn secondary" name="decision" value="reject" type="submit">Refuser</button>
              <button className="btn secondary" name="decision" value="escalate" type="submit">Escalader</button>
            </form>
          </div>
        ))}
      </div>
      <h2 style={{ marginTop: 16 }}>Mes demandes</h2>
      <div className="grid">
        {mine.map((ticket) => (
          <div key={ticket.id} className="card">
            <b>{ticket.status}</b>
            <p className="muted">{ticket.kind} · {ticket.reason}</p>
            {ticket.old_mac ? <p className="muted">{ticket.old_mac}</p> : null}
          </div>
        ))}
      </div>
    </>
  );
}
