import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { currentPeriod, formatInt } from "@/lib/period";
import { monthBill } from "@/lib/billing";

export default async function LeaderboardPage() {
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  const period = currentPeriod();
  const sellers = await sql<{ id: string; name: string; monthly_target: number }>(
    `select r.id, u.name, r.monthly_target from resellers r join users u on u.id = r.user_id
     where r.tenant_id = $1 and r.parent_reseller_id is null`,
    [user?.tenantId],
  );
  const rows = [];
  for (const seller of sellers) {
    const bill = await monthBill(seller.id, period);
    rows.push({ ...seller, sales: bill.sales });
  }
  rows.sort((a, b) => b.sales - a.sales);
  return (
    <>
      <h1>{t.leaderboard}</h1>
      <div className="grid">
        {rows.map((row, index) => (
          <article className="card" key={row.id}>
            <b>{index + 1}. {row.name}</b>
            <p>{formatInt(row.sales, locale)} ventes</p>
            <p className="muted">{row.monthly_target > 0 && row.sales >= row.monthly_target ? "Objectif atteint" : "Objectif en cours"}</p>
            <p className="muted">{index === 0 ? "Badge: premier du mois" : row.sales >= 10000 ? "Badge: gros volume" : "Badge: en progression"}</p>
          </article>
        ))}
      </div>
    </>
  );
}
