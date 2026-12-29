import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { currentPeriod, formatInt, formatMad, recentPeriods } from "@/lib/period";
import { balanceOwed, monthBill } from "@/lib/billing";
import { getSessionUser } from "@/lib/auth";

export default async function StatementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const { t, locale } = await getDict();
  const session = await getSessionUser();
  const reseller = (
    await sql<{ name: string }>(
      `select u.name from resellers r join users u on u.id = r.user_id where r.id = $1 and r.tenant_id = $2`,
      [id, session?.tenantId],
    )
  )[0];
  if (!reseller) notFound();
  const period = query.period && /^\d{4}-\d{2}$/.test(query.period) ? query.period : currentPeriod();
  const bill = await monthBill(id, period);
  const owed = await balanceOwed(id);
  return (
    <>
      <h1>
        {t.statement} · {reseller.name}
      </h1>
      <form className="row" method="get">
        <select name="period" defaultValue={period}>
          {recentPeriods(6).map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <button className="btn secondary" type="submit">
          {t.open}
        </button>
      </form>
      <div className="card" style={{ marginTop: 12 }}>
        <p>
          {t.sold}: {formatInt(bill.sales, locale)}
        </p>
        <p>
          {t.units}: {formatInt(bill.units, locale)}
        </p>
        <p>
          {t.tier}: {bill.tierLabel}
        </p>
        <p>
          {t.unitPrice}: {formatMad(bill.unitPrice, locale)}
        </p>
        <p>
          {t.gross}: {formatMad(bill.gross, locale)}
        </p>
        <p>
          {t.bonus}: {formatMad(bill.bonusMad, locale)}
        </p>
        <p>
          {t.paid}: {formatMad(bill.payments, locale)}
        </p>
        <p>
          {t.due}: {formatMad(bill.due, locale)}
        </p>
        <p>
          {t.owed}: {formatMad(owed, locale)}
        </p>
        <div className="row">
          <a className="btn secondary" href={`/api/export/statement?reseller=${id}&period=${period}&format=csv`}>
            {t.exportCsv}
          </a>
          <a className="btn secondary" href={`/api/export/statement?reseller=${id}&period=${period}&format=pdf`}>
            {t.exportPdf}
          </a>
        </div>
      </div>
    </>
  );
}
