import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { currentPeriod, formatInt, formatMad } from "@/lib/period";
import { activeStats, balanceOwed, downlineTiersFor, monthBill } from "@/lib/billing";
import { Stat } from "@/components/shell";

export default async function MiniDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user?.resellerId || user.parentResellerId) redirect("/reseller");
  const { id } = await params;
  const { t, locale } = await getDict();
  const mini = (
    await sql<{ id: string; name: string; login: string; code: string; credit_balance: number; status: string; monthly_target: number }>(
      `select r.id, u.name, u.login, r.code, r.credit_balance, r.status, r.monthly_target
       from resellers r join users u on u.id = r.user_id
       where r.id = $1 and r.parent_reseller_id = $2`,
      [id, user.resellerId],
    )
  )[0];
  if (!mini) notFound();
  const period = currentPeriod();
  const bill = await monthBill(id, period);
  const stats = await activeStats(id);
  const owed = await balanceOwed(id);
  const tiers = await downlineTiersFor(id);
  return (
    <>
      <h1>{mini.name}</h1>
      <p className="muted">{mini.login}</p>
      <div className="grid stats">
        <Stat label={t.volumeMonth} value={formatInt(bill.sales, locale)} />
        <Stat label={t.active} value={formatInt(stats.active, locale)} />
        <Stat label={t.inactive} value={formatInt(stats.inactive, locale)} />
        <Stat label={t.owed} value={formatMad(owed, locale)} />
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <p className="muted">Le lien d&apos;inscription de ce mini-grossiste reste privé. Il le gère depuis son propre compte.</p>
        <p>
          <Link href={`/reseller/minis/${id}/releve`}>{t.statement}</Link>
        </p>
      </div>
      <form className="card" style={{ marginTop: 12 }} action="/api/reseller/credits" method="post">
        <h2>{t.giveCredits}</h2>
        <input type="hidden" name="id" value={id} />
        <label className="field">{t.creditsToAdd}<input name="credits" type="number" min={1} required /></label>
        <button className="btn" type="submit">{t.save}</button>
      </form>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{t.downlinePrice}</h2>
        <ul>
          {tiers.map((tier) => (
            <li key={tier.id || tier.label}>
              {tier.label}: {formatMad(Number(tier.unit_price_mad), locale)}
            </li>
          ))}
        </ul>
        <form action="/api/reseller/tiers" method="post">
          <input type="hidden" name="resellerId" value={id} />
          <label className="field">{t.minVolume}<input name="minVolume" type="number" min={0} required /></label>
          <label className="field">{t.unitPrice}<input name="unitPrice" type="number" step="0.01" min={0} required /></label>
          <label className="field">{t.tier}<input name="label" required /></label>
          <button className="btn" type="submit">{t.save}</button>
        </form>
      </div>
      <form className="card" style={{ marginTop: 12 }} action="/api/reseller/target" method="post">
        <h2>{t.target}</h2>
        <input type="hidden" name="id" value={id} />
        <label className="field">{t.target}<input name="target" type="number" min={0} defaultValue={mini.monthly_target} /></label>
        <button className="btn" type="submit">{t.save}</button>
      </form>
      <form className="card" style={{ marginTop: 12 }} action="/api/password-reset" method="post">
        <h2>{t.resetPassword}</h2>
        <input type="hidden" name="resellerId" value={id} />
        <label className="field">{t.password}<input name="password" type="password" minLength={8} required /></label>
        <button className="btn" type="submit">{t.save}</button>
      </form>
    </>
  );
}
