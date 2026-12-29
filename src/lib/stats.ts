import { sql } from "./db";
import { currentPeriod, periodBounds, shiftPeriod } from "./period";
import { activeStats, monthVolume } from "./billing";

export type SellerStats = {
  renewalRate: number;
  churn: number;
  activeRate: number;
  growth: number;
  target: number;
  sales: number;
  progress: number;
  trials: number;
  converted: number;
  conversion: number;
};

export async function sellerStats(resellerId: string): Promise<SellerStats> {
  const period = currentPeriod();
  const previous = shiftPeriod(period, -1);
  const volume = await monthVolume(resellerId, period);
  const before = await monthVolume(resellerId, previous);
  const stats = await activeStats(resellerId);
  const bounds = periodBounds(period);
  const renewals = await sql<{ n: string }>(
    `select count(*)::text as n from sale_events
     where kind = 'renew'
       and (reseller_id = $1 or reseller_id in (select id from resellers where parent_reseller_id = $1))
       and sold_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Casablanca')
       and sold_at < ($3::date::timestamp AT TIME ZONE 'Africa/Casablanca')`,
    [resellerId, bounds.start, bounds.end],
  );
  const expired = await sql<{ n: string }>(
    `select count(*)::text as n from subscriptions
     where (reseller_id = $1 or reseller_id in (select id from resellers where parent_reseller_id = $1))
       and (status <> 'active' or expires_at < now())
       and expires_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Casablanca')
       and expires_at < ($3::date::timestamp AT TIME ZONE 'Africa/Casablanca')`,
    [resellerId, bounds.start, bounds.end],
  );
  const renewed = Number(renewals[0]?.n ?? 0);
  const lost = Number(expired[0]?.n ?? 0);
  const trials = await sql<{ trials: string; converted: string }>(
    `select
       count(*) filter (where created_via = 'trial' or is_trial or trial_converted_at is not null)::text as trials,
       count(*) filter (where trial_converted_at is not null)::text as converted
     from subscriptions
     where reseller_id = $1 or reseller_id in (select id from resellers where parent_reseller_id = $1)`,
    [resellerId],
  );
  const trialCount = Number(trials[0]?.trials ?? 0);
  const converted = Number(trials[0]?.converted ?? 0);
  const targetRow = await sql<{ monthly_target: number }>("select monthly_target from resellers where id = $1", [resellerId]);
  const target = Number(targetRow[0]?.monthly_target ?? 0);
  const growth = before.sales === 0 ? (volume.sales > 0 ? 100 : 0) : ((volume.sales - before.sales) / before.sales) * 100;
  return {
    renewalRate: renewed + lost === 0 ? 0 : (renewed / (renewed + lost)) * 100,
    churn: stats.total === 0 ? 0 : (stats.inactive / stats.total) * 100,
    activeRate: stats.rate,
    growth,
    target,
    sales: volume.sales,
    progress: target <= 0 ? 0 : Math.min(100, (volume.sales / target) * 100),
    trials: trialCount,
    converted,
    conversion: trialCount === 0 ? 0 : (converted / trialCount) * 100,
  };
}
