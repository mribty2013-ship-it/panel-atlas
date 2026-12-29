import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { currentPeriod, formatInt, formatMad } from "@/lib/period";
import { balanceOwed, monthBill } from "@/lib/billing";

export default async function MiniStatement({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user?.resellerId || user.parentResellerId) redirect("/reseller");
  const { id } = await params;
  const { t, locale } = await getDict();
  const mini = (
    await sql<{ name: string }>(
      `select u.name from resellers r join users u on u.id = r.user_id
       where r.id = $1 and r.parent_reseller_id = $2`,
      [id, user.resellerId],
    )
  )[0];
  if (!mini) notFound();
  const period = currentPeriod();
  const bill = await monthBill(id, period);
  const owed = await balanceOwed(id);
  return (
    <>
      <h1>{t.statement} · {mini.name}</h1>
      <div className="card">
        <p>{t.sold}: {formatInt(bill.sales, locale)}</p>
        <p>{t.tier}: {bill.tierLabel}</p>
        <p>{t.gross}: {formatMad(bill.gross, locale)}</p>
        <p>{t.paid}: {formatMad(bill.payments, locale)}</p>
        <p>{t.owed}: {formatMad(owed, locale)}</p>
        <div className="row">
          <a className="btn secondary" href={`/api/export/statement?reseller=${id}&period=${period}&format=csv`}>{t.exportCsv}</a>
          <a className="btn secondary" href={`/api/export/statement?reseller=${id}&period=${period}&format=pdf`}>{t.exportPdf}</a>
        </div>
      </div>
    </>
  );
}
