import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { pollHealthIfDue } from "@/lib/health";

export default async function ChannelsPage() {
  const user = await getSessionUser();
  const { t } = await getDict();
  await pollHealthIfDue(user?.tenantId ?? null);
  const channels = await sql<{ name: string; status: string; affected: number; detail: string | null; updated_at: string }>(
    `select name, status, affected, detail, updated_at::text from channels
     where tenant_id = $1 order by case status when 'down' then 0 when 'unstable' then 1 else 2 end, name`,
    [user?.tenantId],
  );
  const incidents = await sql<{ plain_reason: string; suggested_fix: string; status: string; server_side: boolean }>(
    `select plain_reason, suggested_fix, status, server_side from watch_incidents
     where tenant_id = $1 order by created_at desc limit 30`,
    [user?.tenantId],
  );
  const chat = (await sql<{ telegram_chat_id: string | null }>("select telegram_chat_id from users where id = $1", [user!.id]))[0];
  return (
    <>
      <h1>{t.channels}</h1>
      <form action="/api/health/poll" method="post" className="row">
        <button className="btn secondary" type="submit">Actualiser</button>
      </form>
      <div className="grid">
        {channels.map((row) => (
          <article className="card" key={row.name}>
            <b>{row.name}</b>
            <p>{row.status === "down" ? "Coupée" : row.status === "unstable" ? "Instable" : "En ligne"}</p>
            <p className="muted">{row.detail}</p>
            <p className="muted">{row.affected} clients touchés</p>
            <p className="muted">Contrôlée {row.updated_at.slice(0, 16).replace("T", " ")}</p>
          </article>
        ))}
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>Alertes</h2>
        <ul>
          {incidents.map((row, index) => (
            <li key={index}>{row.server_side ? "Serveur" : "Ligne"} · {row.plain_reason} · {row.suggested_fix} · {row.status === "open" ? "Ouverte" : row.status === "escalated" ? "Transmise" : "Résolue"}</li>
          ))}
        </ul>
      </div>
      <form className="card" style={{ marginTop: 12 }} action="/api/alerts/telegram" method="post">
        <label className="field">Chat Telegram pour les alertes<input name="telegram" defaultValue={chat?.telegram_chat_id ?? ""} /></label>
        <button className="btn secondary" type="submit">Enregistrer</button>
      </form>
    </>
  );
}
