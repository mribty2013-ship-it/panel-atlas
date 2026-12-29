import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { formatInt, formatMad } from "@/lib/period";
import { collectionRows } from "@/lib/collections";

export default async function MiniPayments({ searchParams }: { searchParams: Promise<{ tri?: string }> }) {
  const user = await getSessionUser();
  if (!user?.resellerId || user.parentResellerId) redirect("/reseller");
  const { t, locale } = await getDict();
  const sort = (await searchParams).tri ?? "owed";
  const rows = await collectionRows({ parentId: user.resellerId, sort });
  const label = { paid: t.paidStatus, due: t.dueStatus, late: t.lateStatus };
  return (
    <>
      <h1>{t.payments}</h1>
      <div className="row">
        <a className="btn secondary" href="/reseller/paiements?tri=volume">{t.sortVolume}</a>
        <a className="btn secondary" href="/reseller/paiements?tri=owed">{t.sortOwed}</a>
        <a className="btn secondary" href="/reseller/paiements?tri=status">{t.sortStatus}</a>
      </div>
      <div className="card table-wrap" style={{ marginTop: 12 }}>
        <table>
          <thead>
            <tr>
              <th>{t.mini}</th>
              <th>{t.status}</th>
              <th>{t.sold}</th>
              <th>{t.remainingMonth}</th>
              <th>{t.owedTotal}</th>
              <th>{t.dueDate}</th>
              <th>{t.bonusGive}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>{label[row.status]}</td>
                <td>{formatInt(row.sales, locale)}</td>
                <td>{formatMad(row.remaining, locale)}</td>
                <td>{formatMad(row.owed, locale)}</td>
                <td>{row.dueDate}</td>
                <td>{formatMad(row.bonus, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form className="card" style={{ marginTop: 12 }} action="/api/reseller/bonus-tiers" method="post">
        <h2>{t.bonusGive}</h2>
        <label className="field">{t.minVolume}<input name="minVolume" type="number" min={0} required /></label>
        <label className="field">{t.amount}<input name="bonus" type="number" step="0.01" min={0} required /></label>
        <label className="field">{t.tier}<input name="label" required /></label>
        <button className="btn" type="submit">{t.save}</button>
      </form>
      <form className="card" style={{ marginTop: 12 }} action="/api/reseller/payments" method="post">
        <label className="field">
          {t.mini}
          <select name="resellerId" required>
            {rows.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {t.amount}
          <input name="amount" type="number" step="0.01" min="0.01" required />
        </label>
        <label className="field">
          {t.payDate}
          <input name="paidAt" type="date" required />
        </label>
        <button className="btn" type="submit">
          {t.recordPayment}
        </button>
      </form>
    </>
  );
}
