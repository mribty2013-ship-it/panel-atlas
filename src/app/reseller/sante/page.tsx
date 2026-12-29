import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { pollHealthIfDue } from "@/lib/health";

function labelState(state: string | null): string {
  const labels: Record<string, string> = {
    active: "Active",
    suspended: "Suspendue",
    expired: "Expirée",
    banned_device: "Appareil refusé",
    banned_ip: "IP refusée",
    max_connections: "Trop de connexions",
    app_blocked: "Application bloquée",
    channel_down: "Chaîne coupée",
    isp_dns: "Blocage FAI ou DNS",
    bad_credentials: "Identifiants incorrects",
  };
  return labels[state ?? ""] ?? "À contrôler";
}

function labelStatus(status: string): string {
  if (status === "open") return "Ouverte";
  if (status === "escalated") return "Transmise au niveau supérieur";
  if (status === "resolved") return "Résolue";
  return status;
}

export default async function HealthPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await getSessionUser();
  const { t } = await getDict();
  await pollHealthIfDue(user?.tenantId ?? null);
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const scope = user!.parentResellerId
    ? "s.reseller_id = $1"
    : "(s.reseller_id = $1 or s.reseller_id in (select id from resellers where parent_reseller_id = $1))";
  const rows = await sql<{
    id: string;
    customer_name: string;
    line_username: string;
    device_mac: string | null;
    state: string | null;
    reason: string | null;
    since_at: string | null;
    channel_name: string | null;
    connections: number | null;
  }>(
    `select s.id, s.customer_name, s.line_username, s.device_mac,
            case
              when s.status = 'suspended' then 'suspended'
              when s.status = 'expired' or s.expires_at < now() then 'expired'
              else coalesce(h.state, 'active')
            end as state,
            case
              when s.status = 'suspended' then 'La ligne est bloquée ou suspendue.'
              when s.status = 'expired' or s.expires_at < now() then 'La ligne a expiré.'
              else h.reason
            end as reason,
            case
              when s.status = 'expired' or s.expires_at < now() then s.expires_at::text
              else coalesce(h.since_at, s.expires_at)::text
            end as since_at,
            h.channel_name, h.connections
     from subscriptions s
     left join line_health h on h.subscription_id = s.id
     where ${scope}
       and (
         $2 = '' and (
           s.status = 'suspended'
           or coalesce(h.state, 'active') not in ('active', 'expired')
           or (
             (s.status = 'expired' or s.expires_at < now())
             and s.customer_user_id is not null
           )
           or s.line_username like 'sante.%'
           or s.line_username in ('casa.client', 'relance.casa.1', 'demo.client')
         )
         or $2 <> '' and (s.customer_name ilike '%' || $2 || '%' or s.line_username ilike '%' || $2 || '%' or coalesce(s.device_mac, '') ilike '%' || $2 || '%')
       )
     order by case
       when coalesce(h.state, s.status) in ('channel_down', 'max_connections', 'banned_device', 'banned_ip', 'app_blocked', 'isp_dns', 'bad_credentials') then 0
       else 1
     end, s.customer_name
     limit 40`,
    [user!.resellerId, q],
  );
  const incidents = await sql<{ id: string; plain_reason: string; suggested_fix: string; status: string; channel_name: string | null; server_side: boolean }>(
    `select id, plain_reason, suggested_fix, status, channel_name, server_side
     from watch_incidents
     where (reseller_id = $1 or reseller_id in (select id from resellers where parent_reseller_id = $1))
       and status <> 'resolved'
     order by created_at desc limit 20`,
    [user!.resellerId],
  );
  const reports = await sql<{ id: string; message: string; channel_name: string | null; customer_name: string; line_username: string; device_mac: string | null }>(
    `select c.id, c.message, c.channel_name, s.customer_name, s.line_username, s.device_mac
     from customer_reports c join subscriptions s on s.id = c.subscription_id
     where c.reseller_id = $1 and c.status = 'open'
     order by c.created_at desc limit 20`,
    [user!.resellerId],
  );
  const down = await sql<{ name: string; affected: number; status: string }>(
    `select name, affected, status from channels
     where tenant_id = $1 and status in ('down', 'unstable')
     order by case status when 'down' then 0 else 1 end, name`,
    [user!.tenantId],
  );
  const chat = (await sql<{ telegram_chat_id: string | null }>("select telegram_chat_id from users where id = $1", [user!.id]))[0];
  return (
    <>
      <h1>{t.health}</h1>
      <form action="/api/health/poll" method="post" className="row">
        <button className="btn secondary" type="submit">Actualiser</button>
      </form>
      {down.map((channel) => (
        <div className="banner" key={channel.name}>
          {channel.name} est {channel.status === "down" ? "coupée" : "instable"} côté serveur. {channel.affected} clients touchés. Ce n&apos;est pas un problème de la ligne du client.
        </div>
      ))}
      <form method="get" className="row" style={{ marginTop: 12 }}>
        <label className="field">Chercher un client<input name="q" defaultValue={q} placeholder="Nom ou MAC" /></label>
        <button className="btn secondary" type="submit">Voir l&apos;appareil</button>
      </form>
      <div className="grid">
        {incidents.map((row) => (
          <article className="card" key={row.id}>
            <b>{row.server_side ? "Panne serveur" : "Erreur client"}</b>
            <p>{row.plain_reason}</p>
            <p className="muted">{row.suggested_fix}</p>
            <p className="muted">{labelStatus(row.status)}</p>
          </article>
        ))}
      </div>
      {reports.length > 0 ? (
        <div className="card" style={{ marginTop: 12 }}>
          <h2>Signalements clients</h2>
          <ul>
            {reports.map((row) => (
              <li key={row.id}>{row.customer_name} · {row.device_mac ?? row.line_username} · {row.channel_name ?? "—"} · {row.message}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="grid" style={{ marginTop: 12 }}>
        {rows.map((row) => (
          <article className="card" key={row.id}>
            <b>{row.customer_name}</b>
            <div className="muted">{row.device_mac ?? row.line_username}</div>
            <div>{labelState(row.state)} · {row.reason ?? "Pas encore contrôlée"}</div>
            <div className="muted">Depuis {row.since_at?.slice(0, 16).replace("T", " ") ?? "—"} · {row.channel_name ?? "—"} · {row.connections ?? 0} conn.</div>
            <div className="row" style={{ marginTop: 8 }}>
              <form action="/api/reseller/line-fix" method="post"><input type="hidden" name="id" value={row.id} /><input type="hidden" name="action" value="unblock" /><button className={row.state === "suspended" ? "btn" : "btn secondary"} type="submit">Débloquer</button></form>
              <form action="/api/reseller/line-fix" method="post"><input type="hidden" name="id" value={row.id} /><input type="hidden" name="action" value="reset" /><button className={row.state === "banned_device" || row.state === "banned_ip" || row.state === "app_blocked" ? "btn" : "btn secondary"} type="submit">Réinit. appareil</button></form>
              <form action="/api/reseller/line-fix" method="post"><input type="hidden" name="id" value={row.id} /><input type="hidden" name="action" value="kick" /><button className={row.state === "max_connections" ? "btn" : "btn secondary"} type="submit">Couper l&apos;extra</button></form>
              <form action="/api/reseller/line-fix" method="post"><input type="hidden" name="id" value={row.id} /><input type="hidden" name="action" value="extend" /><button className={row.state === "expired" ? "btn" : "btn secondary"} type="submit">Prolonger</button></form>
            </div>
          </article>
        ))}
      </div>
      <form className="card" style={{ marginTop: 12 }} action="/api/alerts/telegram" method="post">
        <label className="field">Chat Telegram pour les alertes<input name="telegram" defaultValue={chat?.telegram_chat_id ?? ""} /></label>
        <button className="btn secondary" type="submit">Enregistrer</button>
      </form>
    </>
  );
}
