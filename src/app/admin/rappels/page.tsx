import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";

export default async function RemindersPage() {
  const user = await getSessionUser();
  const { t } = await getDict();
  const jobs = await sql<{ recipient: string; body: string; status: string; detail: string | null; created_at: string }>(
    `select recipient, body, status, detail, created_at::text from reminder_jobs
     where tenant_id = $1 order by created_at desc limit 30`,
    [user?.tenantId],
  );
  return (
    <>
      <h1>{t.reminders}</h1>
      <form action="/api/admin/reminders" method="post" className="row">
        <button className="btn" name="action" value="queue" type="submit">Préparer les rappels</button>
        <button className="btn secondary" name="action" value="flush" type="submit">Envoyer la file</button>
      </form>
      <div className="grid" style={{ marginTop: 12 }}>
        {jobs.map((job, index) => (
          <article className="card" key={index}>
            <b>{job.recipient}</b>
            <p>{job.body}</p>
            <p className="muted">{job.status} · {job.detail}</p>
          </article>
        ))}
      </div>
    </>
  );
}
