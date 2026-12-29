import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { currentPeriod, formatInt, formatMad } from "@/lib/period";
import { balanceOwed, monthBill } from "@/lib/billing";

export default async function ResellerStatement() {
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  const id = user!.resellerId!;
  const period = currentPeriod();
  const bill = await monthBill(id, period);
  const owed = await balanceOwed(id);
  return (
    <>
      <h1>{t.statement}</h1>
      <div className="card">
        <p>
          {t.sold}: {formatInt(bill.sales, locale)}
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
          {t.owed}: {formatMad(owed, locale)}
        </p>
        <div className="row">
          <a className="btn secondary" href={`/api/export/statement?period=${period}&format=csv`}>
            {t.exportCsv}
          </a>
          <a className="btn secondary" href={`/api/export/statement?period=${period}&format=pdf`}>
            {t.exportPdf}
          </a>
        </div>
      </div>
    </>
  );
}
