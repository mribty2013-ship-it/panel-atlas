import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { refreshNotifications } from "@/lib/notify";

export default async function NotificationsPage() {
  const user = await getSessionUser();
  const { t } = await getDict();
  await refreshNotifications({
    id: user!.id,
    role: user!.role,
    resellerId: user!.resellerId,
    parentResellerId: user!.parentResellerId,
  });
  const rows = await sql<{ id: string; body: string; href: string | null; created_at: string }>(
    `select id, body, href, created_at::text from notifications
     where user_id = $1 order by created_at desc limit 30`,
    [user!.id],
  );
  await sql("update notifications set read_at = now() where user_id = $1 and read_at is null", [user!.id]);
  return (
    <>
      <h1>{t.notifications}</h1>
      <div className="card">
        {rows.length === 0 ? <p className="muted">{t.none}</p> : null}
        <ul>
          {rows.map((row) => (
            <li key={row.id}>
              {row.href ? <a href={row.href}>{row.body}</a> : row.body}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
