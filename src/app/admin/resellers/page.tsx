import Link from "next/link";
import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { formatInt } from "@/lib/period";
import { getSessionUser } from "@/lib/auth";

export default async function ResellersPage() {
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  const rows = await sql<{
    id: string;
    name: string;
    login: string;
    city: string | null;
    status: string;
    credit_balance: number;
    parent_id: string | null;
    parent_name: string | null;
  }>(
    `select r.id, u.name, u.login, r.city, r.status, r.credit_balance, r.parent_reseller_id as parent_id, p.name as parent_name
     from resellers r
     join users u on u.id = r.user_id
     left join resellers pr on pr.id = r.parent_reseller_id
     left join users p on p.id = pr.user_id
     where r.tenant_id = $1
     order by coalesce(p.name, u.name), r.parent_reseller_id nulls first, u.name`,
    [user?.tenantId],
  );
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>{t.network}</h1>
        <Link className="btn" href="/admin/resellers/new">
          {t.createReseller}
        </Link>
      </div>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t.name}</th>
              <th>{t.level}</th>
              <th>{t.credits}</th>
              <th>{t.status}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  {row.parent_id ? "↳ " : ""}
                  {row.name}
                  <div className="muted">{row.login}</div>
                </td>
                <td>{row.parent_id ? t.mini : t.grossiste}</td>
                <td>{formatInt(row.credit_balance, locale)}</td>
                <td>
                  <span className={row.status === "active" ? "pill" : "pill bad"}>{row.status === "active" ? t.active : t.suspended}</span>
                </td>
                <td>
                  <Link href={`/admin/resellers/${row.id}`}>{t.open}</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
