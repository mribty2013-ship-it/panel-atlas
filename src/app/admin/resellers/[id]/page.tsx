import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { currentPeriod, formatInt, formatMad } from "@/lib/period";
import { activeStats, balanceOwed, downlineTiersFor, monthBill, tiersFor } from "@/lib/billing";
import { sellerStats } from "@/lib/stats";
import { Stat } from "@/components/shell";
import { getSessionUser } from "@/lib/auth";

export default async function ResellerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t, locale } = await getDict();
  const session = await getSessionUser();
  if (!session?.tenantId) notFound();
  const reseller = (
    await sql<{
      id: string;
      name: string;
      login: string;
      city: string | null;
      phone: string | null;
      status: string;
      credit_balance: number;
      code: string;
      parent_reseller_id: string | null;
      monthly_target: number;
    }>(
      `select r.id, u.name, u.login, r.city, u.phone, r.status, r.credit_balance, r.code, r.parent_reseller_id, r.monthly_target
       from resellers r join users u on u.id = r.user_id where r.id = $1 and r.tenant_id = $2`,
      [id, session.tenantId],
    )
  )[0];
  if (!reseller) notFound();
  const period = currentPeriod();
  const bill = await monthBill(id, period);
  const stats = await activeStats(id);
  const owed = await balanceOwed(id);
  const mini = Boolean(reseller.parent_reseller_id);
  const tiers = mini ? await downlineTiersFor(id) : await tiersFor(id);
  const ownTiers = await sql<{ n: string }>("select count(*)::text as n from price_tiers where reseller_id = $1", [id]);
  const perf = await sellerStats(id);
  const children = mini
    ? []
    : await sql<{ id: string; name: string }>(
        `select r.id, u.name from resellers r join users u on u.id = r.user_id where r.parent_reseller_id = $1 order by u.name`,
        [id],
      );
  return (
    <>
      <h1>{reseller.name}</h1>
      <p className="muted">
        {mini ? t.mini : t.grossiste} · {reseller.city} · {reseller.login} · lien privé
      </p>
      <div className="card">
        <p>{t.renewalRate}: {perf.renewalRate.toFixed(1)} %</p>
        <p>{t.churn}: {perf.churn.toFixed(0)} %</p>
        <p>{t.growth}: {perf.growth.toFixed(0)} %</p>
        <p>{t.conversion}: {perf.conversion.toFixed(0)} %</p>
        <p>{t.target}: {formatInt(perf.sales, locale)} / {formatInt(perf.target, locale)}</p>
        {children.length > 0 ? (
          <ul>
            {children.map((child) => (
              <li key={child.id}><Link href={`/admin/resellers/${child.id}`}>{t.mini} · {child.name}</Link></li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="grid stats">
        <Stat label={t.volumeMonth} value={formatInt(bill.sales, locale)} />
        <Stat label={t.active} value={formatInt(stats.active, locale)} />
        <Stat label={t.inactive} value={formatInt(stats.inactive, locale)} />
        <Stat label={t.owed} value={formatMad(owed, locale)} />
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <p>
          {t.tier}: {bill.tierLabel} · {formatMad(bill.unitPrice, locale)}
        </p>
        <p>
          {t.revenue}: {formatMad(bill.gross, locale)}
        </p>
        <p>
          {t.credits}: {formatInt(reseller.credit_balance, locale)}
        </p>
        <div className="row">
          <Link className="btn" href={`/admin/resellers/${id}/statement`}>
            {t.statement}
          </Link>
          <form action="/api/admin/reseller-status" method="post">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="status" value={reseller.status === "active" ? "suspended" : "active"} />
            <button className={reseller.status === "active" ? "btn danger" : "btn"} type="submit">
              {reseller.status === "active" ? t.suspend : t.reactivate}
            </button>
          </form>
        </div>
      </div>
      {mini ? null : <form className="card" style={{ marginTop: 12 }} action="/api/admin/credits" method="post">
        <h2>{t.addCredits}</h2>
        <input type="hidden" name="id" value={id} />
        <label className="field">
          {t.creditsToAdd}
          <input name="credits" type="number" required />
        </label>
        <button className="btn" type="submit">
          {t.save}
        </button>
      </form>}
      <form className="card" style={{ marginTop: 12 }} action="/api/reseller/target" method="post">
        <h2>{t.target}</h2>
        <input type="hidden" name="id" value={id} />
        <label className="field">{t.target}<input name="target" type="number" min={0} defaultValue={reseller.monthly_target} /></label>
        <button className="btn" type="submit">{t.save}</button>
      </form>
      <form className="card" style={{ marginTop: 12 }} action="/api/password-reset" method="post">
        <h2>{t.resetPassword}</h2>
        <input type="hidden" name="resellerId" value={id} />
        <label className="field">{t.password}<input name="password" type="password" minLength={8} required /></label>
        <button className="btn" type="submit">{t.save}</button>
      </form>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{mini ? t.downlinePrice : Number(ownTiers[0]?.n ?? 0) > 0 ? t.override : t.globalTiers}</h2>
        <ul>
          {tiers.map((tier) => (
            <li key={tier.id}>
              {tier.label}: {t.minVolume} {tier.min_volume} → {formatMad(Number(tier.unit_price_mad), locale)}
            </li>
          ))}
        </ul>
        {mini ? null : <form action="/api/admin/tiers" method="post">
          <input type="hidden" name="resellerId" value={id} />
          <label className="field">
            {t.minVolume}
            <input name="minVolume" type="number" min={0} required />
          </label>
          <label className="field">
            {t.unitPrice}
            <input name="unitPrice" type="number" step="0.01" min={0} required />
          </label>
          <label className="field">
            {t.tier}
            <input name="label" required />
          </label>
          <button className="btn" type="submit">
            {t.save}
          </button>
        </form>}
        {mini ? null : <form action="/api/admin/tiers" method="post" style={{ marginTop: 8 }}>
          <input type="hidden" name="resellerId" value={id} />
          <input type="hidden" name="clear" value="1" />
          <button className="btn secondary" type="submit">
            {t.useGlobal}
          </button>
        </form>}
      </div>
    </>
  );
}
