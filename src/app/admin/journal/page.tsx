import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export default async function JournalPage() {
  const user = await getSessionUser();
  const { t } = await getDict();
  const rows = await sql<{ created_at: string; actor: string | null; action: string; detail: string }>(
    `select a.created_at::text, u.login as actor, a.action, a.detail
     from audit_log a
     left join users u on u.id = a.actor_user_id
     where u.tenant_id = $1
     order by a.created_at desc
     limit 80`,
    [user?.tenantId],
  );
  return (
    <>
      <h1>{t.journal}</h1>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t.when}</th>
              <th>{t.loginId}</th>
              <th>{t.journalAction}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={`${row.created_at}-${index}`}>
                <td>{row.created_at.slice(0, 16).replace("T", " ")}</td>
                <td>{row.actor ?? "—"}</td>
                <td>{row.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
