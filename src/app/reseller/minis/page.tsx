import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { currentPeriod, formatInt, formatMad } from "@/lib/period";
import { activeStats, balanceOwed, monthBill } from "@/lib/billing";

export default async function MinisPage() {
  const user = await getSessionUser();
  if (!user?.resellerId || user.parentResellerId) redirect("/reseller");
  const { t, locale } = await getDict();
  const period = currentPeriod();
  const minis = await sql<{ id: string; name: string; code: string; credit_balance: number; status: string }>(
    `select r.id, u.name, r.code, r.credit_balance, r.status
     from resellers r join users u on u.id = r.user_id
     where r.parent_reseller_id = $1 order by u.name`,
    [user.resellerId],
  );
  const rows = [];
  for (const mini of minis) {
    rows.push({
      ...mini,
      bill: await monthBill(mini.id, period),
      stats: await activeStats(mini.id),
      owed: await balanceOwed(mini.id),
    });
  }
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>{t.minis}</h1>
        <Link className="btn" href="/reseller/minis/new">
          {t.createMini}
        </Link>
      </div>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t.name}</th>
              <th>{t.sold}</th>
              <th>{t.active}</th>
              <th>{t.inactive}</th>
              <th>{t.owed}</th>
              <th>{t.credits}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <Link href={`/reseller/minis/${row.id}`}>{row.name}</Link>
                  <div className="muted">Lien privé du mini-grossiste</div>
                </td>
                <td>{formatInt(row.bill.sales, locale)}</td>
                <td>{formatInt(row.stats.active, locale)}</td>
                <td>{formatInt(row.stats.inactive, locale)}</td>
                <td>{formatMad(row.owed, locale)}</td>
                <td>{formatInt(row.credit_balance, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
