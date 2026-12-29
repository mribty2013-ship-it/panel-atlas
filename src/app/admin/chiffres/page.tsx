import Link from "next/link";
import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { currentPeriod, formatInt, formatMad } from "@/lib/period";
import { activeStats, balanceOwed, monthBill, ownMonthVolume, refreshBonusAwards, trend } from "@/lib/billing";
import { refreshExpired } from "@/lib/expiry";
import { followCounts } from "@/lib/followup";
import { Bars, Stat } from "@/components/shell";
import { getSessionUser } from "@/lib/auth";

export default async function AdminDashboard() {
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  await refreshExpired();
  const period = currentPeriod();
  await refreshBonusAwards(period, user?.tenantId ?? null);
  const grossistes = await sql<{ id: string; name: string; city: string | null }>(
    `select r.id, u.name, r.city from resellers r join users u on u.id = r.user_id
     where r.parent_reseller_id is null and r.tenant_id = $1 order by u.name`,
    [user?.tenantId],
  );
  const minis = await sql<{ id: string; name: string; parent: string }>(
    `select r.id, u.name, p.name as parent
     from resellers r
     join users u on u.id = r.user_id
     join resellers pr on pr.id = r.parent_reseller_id
     join users p on p.id = pr.user_id
     where r.tenant_id = $1
     order by p.name, u.name`,
    [user?.tenantId],
  );
  const rows = [];
  for (const reseller of grossistes) {
    const bill = await monthBill(reseller.id, period);
    const stats = await activeStats(reseller.id);
    const owed = await balanceOwed(reseller.id);
    rows.push({ ...reseller, bill, stats, owed });
  }
  rows.sort((a, b) => b.bill.sales - a.bill.sales);
  const miniRows: { id: string; name: string; parent: string; bill: { sales: number }; stats: { active: number; inactive: number } }[] = [];
  for (const mini of minis) {
    const bill = await monthBill(mini.id, period);
    const stats = await activeStats(mini.id);
    miniRows.push({ ...mini, bill, stats });
  }
  const totals = rows.reduce(
    (acc, row) => {
      acc.sales += row.bill.sales;
      acc.active += row.stats.active;
      acc.inactive += row.stats.inactive;
      acc.revenue += row.bill.gross;
      acc.owed += row.owed;
      return acc;
    },
    { sales: 0, active: 0, inactive: 0, revenue: 0, owed: 0 },
  );
  const miniSales = miniRows.reduce((sum, row) => sum + row.bill.sales, 0);
  const follow = await followCounts("admin", null, user?.tenantId ?? null);
  const series = await trend(null, 6, user?.tenantId ?? null);
  const direct = [];
  for (const reseller of grossistes) {
    direct.push(await ownMonthVolume(reseller.id, period));
  }
  const directSales = direct.reduce((sum, item) => sum + item.sales, 0);
  return (
    <>
      <h1>{t.dashboard}</h1>
      <p className="muted">
        {t.owner} · {period}
      </p>
      <div className="grid stats">
        <Stat label={t.volumeMonth} value={formatInt(totals.sales, locale)} />
        <Stat label={t.active} value={formatInt(totals.active, locale)} />
        <Stat label={t.soon} value={formatInt(follow.soon, locale)} />
        <Stat label={t.expired} value={formatInt(follow.expired, locale)} />
        <Stat label={t.owed} value={formatMad(totals.owed, locale)} />
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{t.levelTotals}</h2>
        <p>
          {t.grossiste}: {formatInt(grossistes.length, locale)} · {t.ownSales} {formatInt(directSales, locale)}
        </p>
        <p>
          {t.mini}: {formatInt(minis.length, locale)} · {t.miniSales} {formatInt(miniSales, locale)}
        </p>
        <p>
          {t.clients}: {formatInt(totals.active + totals.inactive, locale)}
        </p>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{t.trend}</h2>
        <Bars points={series.map((p) => ({ label: p.period, value: p.sales }))} />
        <p className="muted">
          {t.revenue}: {formatMad(totals.revenue, locale)}
        </p>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{t.ranking}</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t.grossiste}</th>
                <th>{t.sold}</th>
                <th>{t.tier}</th>
                <th>{t.active}</th>
                <th>{t.inactive}</th>
                <th>{t.owed}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link href={`/admin/resellers/${row.id}`}>{row.name}</Link>
                  </td>
                  <td>{formatInt(row.bill.sales, locale)}</td>
                  <td>
                    {row.bill.tierLabel} · {formatMad(row.bill.unitPrice, locale)}
                  </td>
                  <td>{formatInt(row.stats.active, locale)}</td>
                  <td>{formatInt(row.stats.inactive, locale)}</td>
                  <td>{formatMad(row.owed, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{t.tree}</h2>
        {rows.map((row) => (
          <div key={row.id} style={{ marginBottom: 10 }}>
            <Link href={`/admin/resellers/${row.id}`}>
              {t.grossiste} · {row.name}
            </Link>
            <ul>
              {miniRows
                .filter((mini) => mini.parent === row.name)
                .map((mini) => (
                  <li key={mini.id}>
                    <Link href={`/admin/resellers/${mini.id}`}>
                      {t.mini} · {mini.name} · {formatInt(mini.bill.sales, locale)}
                    </Link>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}
