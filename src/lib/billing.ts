import { sql } from "./db";
import { currentPeriod, periodBounds, shiftPeriod } from "./period";
import { refreshExpired } from "./expiry";

export type Tier = {
  id: string;
  min_volume: number;
  unit_price_mad: string;
  label: string;
};

export type MonthBill = {
  period: string;
  sales: number;
  units: number;
  tierLabel: string;
  unitPrice: number;
  gross: number;
  bonusMad: number;
  payments: number;
  due: number;
};

function num(value: string | number | null | undefined): number {
  return Number(value ?? 0);
}

const TREE = `(reseller_id = $1 or reseller_id in (select id from resellers where parent_reseller_id = $1))`;

export async function isGrossiste(resellerId: string): Promise<boolean> {
  const rows = await sql<{ parent_reseller_id: string | null }>(
    "select parent_reseller_id from resellers where id = $1",
    [resellerId],
  );
  return Boolean(rows[0] && rows[0].parent_reseller_id == null);
}

export async function tiersFor(resellerId: string): Promise<Tier[]> {
  const own = await sql<Tier>(
    `select id, min_volume, unit_price_mad::text, label
     from price_tiers where reseller_id = $1 order by min_volume`,
    [resellerId],
  );
  if (own.length > 0) return own;
  const tenant = (await sql<{ tenant_id: string | null }>("select tenant_id from resellers where id = $1", [resellerId]))[0];
  return sql<Tier>(
    `select id, min_volume, unit_price_mad::text, label
     from price_tiers
     where reseller_id is null and tenant_id = $1
     order by min_volume`,
    [tenant?.tenant_id],
  );
}

export async function downlineTiersFor(miniId: string): Promise<Tier[]> {
  const parent = await sql<{ parent_reseller_id: string | null }>(
    "select parent_reseller_id from resellers where id = $1",
    [miniId],
  );
  const parentId = parent[0]?.parent_reseller_id;
  if (!parentId) return tiersFor(miniId);
  const own = await sql<Tier>(
    `select id, min_volume, unit_price_mad::text, label
     from downline_tiers where parent_reseller_id = $1 and reseller_id = $2 order by min_volume`,
    [parentId, miniId],
  );
  if (own.length > 0) return own;
  const shared = await sql<Tier>(
    `select id, min_volume, unit_price_mad::text, label
     from downline_tiers where parent_reseller_id = $1 and reseller_id is null order by min_volume`,
    [parentId],
  );
  if (shared.length > 0) return shared;
  return [{ id: "", min_volume: 0, unit_price_mad: "12", label: "Tarif mini" }];
}

export function pickTier(tiers: Tier[], volume: number): Tier {
  const sorted = [...tiers].sort((a, b) => a.min_volume - b.min_volume);
  let chosen = sorted[0];
  for (const tier of sorted) {
    if (volume >= tier.min_volume) chosen = tier;
  }
  if (!chosen) {
    return { id: "", min_volume: 0, unit_price_mad: "10", label: "Tarif de base" };
  }
  return chosen;
}

const MONTH_RANGE = `sold_at >= ($START::date::timestamp AT TIME ZONE 'Africa/Casablanca')
       and sold_at < ($END::date::timestamp AT TIME ZONE 'Africa/Casablanca')`;

export async function monthVolume(resellerId: string, period: string): Promise<{ sales: number; units: number }> {
  const grossiste = await isGrossiste(resellerId);
  const bounds = periodBounds(period);
  const rows = await sql<{ sales: string; units: string }>(
    `select count(*)::text as sales, coalesce(sum(units), 0)::text as units
     from sale_events
     where ${grossiste ? TREE : "reseller_id = $1"}
       and ${MONTH_RANGE.replace("$START", "$2").replace("$END", "$3")}`,
    [resellerId, bounds.start, bounds.end],
  );
  return { sales: num(rows[0]?.sales), units: num(rows[0]?.units) };
}

export async function ownMonthVolume(resellerId: string, period: string): Promise<{ sales: number; units: number }> {
  const bounds = periodBounds(period);
  const rows = await sql<{ sales: string; units: string }>(
    `select count(*)::text as sales, coalesce(sum(units), 0)::text as units
     from sale_events
     where reseller_id = $1
       and ${MONTH_RANGE.replace("$START", "$2").replace("$END", "$3")}`,
    [resellerId, bounds.start, bounds.end],
  );
  return { sales: num(rows[0]?.sales), units: num(rows[0]?.units) };
}

export async function activeStats(resellerId: string): Promise<{ active: number; inactive: number; total: number; rate: number }> {
  await refreshExpired();
  const grossiste = await isGrossiste(resellerId);
  const rows = await sql<{ active: string; inactive: string; total: string }>(
    `select
       count(*) filter (where status = 'active' and expires_at >= now())::text as active,
       count(*) filter (where status <> 'active' or expires_at < now())::text as inactive,
       count(*)::text as total
     from subscriptions
     where ${grossiste ? TREE : "reseller_id = $1"}`,
    [resellerId],
  );
  const active = num(rows[0]?.active);
  const inactive = num(rows[0]?.inactive);
  const total = num(rows[0]?.total);
  return { active, inactive, total, rate: total === 0 ? 0 : (active / total) * 100 };
}

async function grantedBonusMad(resellerId: string, period: string, gross: number): Promise<number> {
  const rows = await sql<{ reward_kind: string; reward_value: string }>(
    `select r.reward_kind, r.reward_value::text
     from bonus_awards a
     join bonus_rules r on r.id = a.rule_id
     where a.reseller_id = $1 and a.period = $2 and a.status = 'granted'
       and r.reward_kind in ('percent', 'fixed_mad')`,
    [resellerId, period],
  );
  return rows.reduce((sum, row) => {
    if (row.reward_kind === "percent") return sum + (gross * num(row.reward_value)) / 100;
    return sum + num(row.reward_value);
  }, 0);
}

async function monthPayments(resellerId: string, period: string): Promise<number> {
  const bounds = periodBounds(period);
  const rows = await sql<{ total: string }>(
    `select coalesce(sum(amount_mad), 0)::text as total
     from payments
     where reseller_id = $1 and paid_at >= $2::date and paid_at < $3::date`,
    [resellerId, bounds.start, bounds.end],
  );
  return num(rows[0]?.total);
}

export async function monthBill(resellerId: string, period: string): Promise<MonthBill> {
  const grossiste = await isGrossiste(resellerId);
  const volume = grossiste ? await monthVolume(resellerId, period) : await ownMonthVolume(resellerId, period);
  const tier = pickTier(grossiste ? await tiersFor(resellerId) : await downlineTiersFor(resellerId), volume.sales);
  const unitPrice = num(tier.unit_price_mad);
  const gross = volume.units * unitPrice;
  const bonusMad = grossiste ? await grantedBonusMad(resellerId, period, gross) : 0;
  const payments = await monthPayments(resellerId, period);
  return {
    period,
    sales: volume.sales,
    units: volume.units,
    tierLabel: tier.label,
    unitPrice,
    gross,
    bonusMad,
    payments,
    due: gross - bonusMad - payments,
  };
}

export async function balanceOwed(resellerId: string): Promise<number> {
  const grossiste = await isGrossiste(resellerId);
  const tiers = grossiste ? await tiersFor(resellerId) : await downlineTiersFor(resellerId);
  const sales = await sql<{ period: string; sales: string; units: string }>(
    `select to_char(sold_at at time zone 'Africa/Casablanca', 'YYYY-MM') as period,
            count(*)::text as sales,
            coalesce(sum(units), 0)::text as units
     from sale_events
     where ${grossiste ? TREE : "reseller_id = $1"}
     group by 1`,
    [resellerId],
  );
  const payments = await sql<{ period: string; total: string }>(
    `select to_char(paid_at, 'YYYY-MM') as period, coalesce(sum(amount_mad), 0)::text as total
     from payments
     where reseller_id = $1
     group by 1`,
    [resellerId],
  );
  const bonuses = grossiste
    ? await sql<{ period: string; reward_kind: string; reward_value: string }>(
        `select a.period, r.reward_kind, r.reward_value::text
         from bonus_awards a
         join bonus_rules r on r.id = a.rule_id
         where a.reseller_id = $1 and a.status = 'granted'
           and r.reward_kind in ('percent', 'fixed_mad')`,
        [resellerId],
      )
    : [];
  const salesBy = new Map(sales.map((row) => [row.period, row]));
  const payBy = new Map(payments.map((row) => [row.period, num(row.total)]));
  const periods = new Set([...salesBy.keys(), ...payBy.keys()]);
  let owed = 0;
  for (const period of periods) {
    const volume = salesBy.get(period);
    const salesCount = num(volume?.sales);
    const units = num(volume?.units);
    const tier = pickTier(tiers, salesCount);
    const gross = units * num(tier.unit_price_mad);
    let bonusMad = 0;
    if (grossiste) {
      for (const award of bonuses) {
        if (award.period !== period) continue;
        if (award.reward_kind === "percent") bonusMad += (gross * num(award.reward_value)) / 100;
        else bonusMad += num(award.reward_value);
      }
    }
    owed += gross - bonusMad - (payBy.get(period) ?? 0);
  }
  return owed;
}

export async function volumeBonusMad(ownerResellerId: string | null, volume: number, tenantId: string | null = null): Promise<{ amount: number; label: string }> {
  const rows = await sql<{ min_volume: number; bonus_mad: string; label: string }>(
    ownerResellerId
      ? `select min_volume, bonus_mad::text, label from volume_bonus_tiers
         where owner_reseller_id = $1 order by min_volume`
      : `select min_volume, bonus_mad::text, label from volume_bonus_tiers
         where owner_reseller_id is null and tenant_id = $1 order by min_volume`,
    ownerResellerId ? [ownerResellerId] : [tenantId],
  );
  let chosen = { amount: 0, label: "—" };
  for (const row of rows) {
    if (volume >= row.min_volume) chosen = { amount: num(row.bonus_mad), label: row.label };
  }
  return chosen;
}

export async function refreshBonusAwards(period = currentPeriod(), tenantId: string | null = null): Promise<void> {
  if (!tenantId) return;
  await refreshExpired();
  const rules = await sql<{
    id: string;
    kind: string;
    threshold: string;
    reseller_id: string | null;
    tenant_id: string | null;
  }>("select id, kind, threshold::text, reseller_id, tenant_id from bonus_rules where active = true and tenant_id = $1", [tenantId]);
  const resellers = await sql<{ id: string; tenant_id: string | null }>(
    "select id, tenant_id from resellers where parent_reseller_id is null and tenant_id = $1",
    [tenantId],
  );
  for (const reseller of resellers) {
    const volume = await monthVolume(reseller.id, period);
    const stats = await activeStats(reseller.id);
    for (const rule of rules) {
      if (rule.tenant_id && rule.tenant_id !== reseller.tenant_id) continue;
      if (rule.reseller_id && rule.reseller_id !== reseller.id) continue;
      const metric = rule.kind === "volume" ? volume.sales : stats.rate;
      const qualified = metric >= num(rule.threshold);
      await sql(
        `insert into bonus_awards (reseller_id, rule_id, period, qualified, metric_value, status)
         values ($1, $2, $3, $4, $5, 'pending')
         on conflict (reseller_id, rule_id, period) do update
           set qualified = excluded.qualified,
               metric_value = excluded.metric_value
         where bonus_awards.status = 'pending'`,
        [reseller.id, rule.id, period, qualified, metric.toFixed(2)],
      );
    }
  }
}

export async function trend(
  resellerId: string | null,
  months = 6,
  tenantId: string | null = null,
): Promise<{ period: string; sales: number; revenue: number }[]> {
  const end = currentPeriod();
  const out = [];
  for (let i = months - 1; i >= 0; i--) {
    const period = shiftPeriod(end, -i);
    if (resellerId) {
      const bill = await monthBill(resellerId, period);
      out.push({ period, sales: bill.sales, revenue: bill.gross });
    } else {
      if (!tenantId) {
        out.push({ period, sales: 0, revenue: 0 });
        continue;
      }
      const resellers = await sql<{ id: string }>(
        "select id from resellers where parent_reseller_id is null and tenant_id = $1",
        [tenantId],
      );
      let sales = 0;
      let revenue = 0;
      for (const reseller of resellers) {
        const bill = await monthBill(reseller.id, period);
        sales += bill.sales;
        revenue += bill.gross;
      }
      out.push({ period, sales, revenue });
    }
  }
  return out;
}
