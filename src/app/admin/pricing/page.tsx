import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { formatMad } from "@/lib/period";
import { getSessionUser } from "@/lib/auth";

export default async function PricingPage() {
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  const tiers = await sql<{ id: string; min_volume: number; unit_price_mad: string; label: string }>(
    "select id, min_volume, unit_price_mad::text, label from price_tiers where reseller_id is null and tenant_id = $1 order by min_volume",
    [user?.tenantId],
  );
  return (
    <>
      <h1>{t.pricing}</h1>
      <p className="muted">{t.creditPriceHint}</p>
      <div className="card">
        <h2>{t.globalTiers}</h2>
        <ul>
          {tiers.map((tier) => (
            <li key={tier.id}>
              {tier.label}: {t.minVolume} {tier.min_volume} → {formatMad(Number(tier.unit_price_mad), locale)}
            </li>
          ))}
        </ul>
        <form action="/api/admin/tiers" method="post">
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
        </form>
      </div>
    </>
  );
}
