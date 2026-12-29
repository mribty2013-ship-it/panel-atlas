import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { currentPeriod, formatInt, formatMad } from "@/lib/period";
import { balanceOwed, downlineTiersFor, monthBill, tiersFor } from "@/lib/billing";
import { Stat } from "@/components/shell";

export default async function SupplierAccount() {
  const user = await getSessionUser();
  const { t, locale } = await getDict();
  const id = user!.resellerId!;
  const reseller = (
    await sql<{
      status: string;
      credit_balance: number;
      parent_reseller_id: string | null;
      parent_name: string | null;
      access_until: string | null;
    }>(
      `select r.status, r.credit_balance, r.parent_reseller_id, p.name as parent_name, r.access_until::text
       from resellers r
       left join resellers pr on pr.id = r.parent_reseller_id
       left join users p on p.id = pr.user_id
       where r.id = $1`,
      [id],
    )
  )[0];
  const period = currentPeriod();
  const bill = await monthBill(id, period);
  const owed = await balanceOwed(id);
  const tiers = reseller?.parent_reseller_id ? await downlineTiersFor(id) : await tiersFor(id);
  const bought = await sql<{ total: string }>(
    `select coalesce(sum(delta), 0)::text as total from credit_ledger where reseller_id = $1 and delta > 0`,
    [id],
  );
  const history = await sql<{ created_at: string; delta: number; reason: string }>(
    `select created_at::text, delta, reason from credit_ledger where reseller_id = $1 order by created_at desc limit 12`,
    [id],
  );
  const payments = await sql<{ paid_at: string; amount_mad: string }>(
    `select paid_at::text, amount_mad::text from payments where reseller_id = $1 order by paid_at desc limit 8`,
    [id],
  );
  const paidTotal = await sql<{ total: string }>(
    `select coalesce(sum(amount_mad), 0)::text as total from payments where reseller_id = $1`,
    [id],
  );
  const bonuses = await sql<{ period: string; name: string; status: string; reward_value: string }>(
    `select a.period, r.name, a.status, r.reward_value::text
     from bonus_awards a join bonus_rules r on r.id = a.rule_id
     where a.reseller_id = $1 order by a.period desc limit 8`,
    [id],
  );
  const supplier = reseller?.parent_name ? reseller.parent_name : t.owner;
  return (
    <>
      <h1>{t.supplier}</h1>
      <p className="muted">{supplier}</p>
      <div className="grid stats">
        <Stat label={t.credits} value={formatInt(reseller?.credit_balance ?? 0, locale)} />
        <Stat label="Crédits achetés" value={formatInt(Number(bought[0]?.total ?? 0), locale)} />
        <Stat label={t.tier} value={`${bill.tierLabel} · ${formatMad(bill.unitPrice, locale)}`} />
        <Stat label={t.owed} value={formatMad(Math.max(0, owed), locale)} />
        <Stat label={t.paid} value={formatMad(Number(paidTotal[0]?.total ?? 0), locale)} />
        <Stat label={t.status} value={reseller?.status === "active" ? t.active : t.suspended} />
        <Stat label="Échéance fournisseur" value={reseller?.access_until?.slice(0, 10) ?? "Sans date"} />
        <Stat label={t.dueMonth} value={formatMad(Math.max(0, bill.due), locale)} />
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{t.pricing}</h2>
        <ul>
          {tiers.map((tier) => (
            <li key={tier.id || tier.label}>
              {tier.label}: dès {tier.min_volume} → {formatMad(Number(tier.unit_price_mad), locale)}
            </li>
          ))}
        </ul>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>Historique des achats</h2>
        <ul>
          {history.map((row) => (
            <li key={row.created_at + row.reason}>
              {row.created_at.slice(0, 10)} · {row.delta > 0 ? "+" : ""}
              {row.delta} · {row.reason}
            </li>
          ))}
        </ul>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{t.paid}</h2>
        <ul>
          {payments.length
            ? payments.map((row) => (
                <li key={row.paid_at}>
                  {row.paid_at.slice(0, 10)} · {formatMad(Number(row.amount_mad), locale)}
                </li>
              ))
            : <li>{t.none}</li>}
        </ul>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{t.bonuses}</h2>
        <ul>
          {bonuses.length
            ? bonuses.map((row) => (
                <li key={row.period + row.name}>
                  {row.period} · {row.name} · {row.status === "granted" ? t.granted : row.status === "rejected" ? t.rejected : t.pending} · {row.reward_value}
                </li>
              ))
            : <li>{t.none}</li>}
        </ul>
      </div>
    </>
  );
}
