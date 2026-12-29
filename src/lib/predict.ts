import { sql } from "./db";
import { currentPeriod, shiftPeriod } from "./period";
import { monthBill, monthVolume, volumeBonusMad } from "./billing";

export type RiskRow = {
  id: string;
  name: string;
  phone: string | null;
  score: number;
  reason: string;
};

export async function renewalRisks(tenantId: string | null, resellerId: string | null): Promise<RiskRow[]> {
  const rows = await sql<{
    id: string;
    customer_name: string;
    customer_phone: string | null;
    expires_at: string;
    status: string;
    renews: string;
  }>(
    `select s.id, s.customer_name, s.customer_phone, s.expires_at::text, s.status,
            (select count(*)::text from sale_events e where e.subscription_id = s.id and e.kind = 'renew') as renews
     from subscriptions s
     where ($1::uuid is null or s.tenant_id = $1)
       and ($2::uuid is null or s.reseller_id = $2 or s.reseller_id in (select id from resellers where parent_reseller_id = $2))
     order by s.expires_at
     limit 40`,
    [tenantId, resellerId],
  );
  return rows.map((row) => {
    const days = (new Date(row.expires_at).getTime() - Date.now()) / 86400000;
    const renews = Number(row.renews);
    let score = 20;
    let reason = "Client stable";
    if (row.status !== "active" || days < 0) {
      score = 86;
      reason = "Déjà expiré";
    } else if (days <= 7) {
      score = 72;
      reason = "Expire sous 7 jours";
    } else if (renews === 0) {
      score = 48;
      reason = "Jamais renouvelé";
    }
    return { id: row.id, name: row.customer_name, phone: row.customer_phone, score, reason };
  }).sort((a, b) => b.score - a.score);
}

export async function forecastGrossistes(tenantId: string | null): Promise<
  { id: string; name: string; nextVolume: number; nextRevenue: number; suggestedBonus: number; suggestedTier: string }[]
> {
  const period = currentPeriod();
  const previous = shiftPeriod(period, -1);
  const people = await sql<{ id: string; name: string }>(
    `select r.id, u.name from resellers r join users u on u.id = r.user_id
     where r.parent_reseller_id is null and ($1::uuid is null or r.tenant_id = $1)
     order by u.name`,
    [tenantId],
  );
  const out = [];
  for (const person of people) {
    const now = await monthVolume(person.id, period);
    const before = await monthVolume(person.id, previous);
    const growth = before.sales === 0 ? 1 : now.sales / before.sales;
    const nextVolume = Math.round(now.sales * Math.min(1.25, Math.max(0.85, growth)));
    const bill = await monthBill(person.id, period);
    const unit = nextVolume >= 20000 ? 6 : nextVolume >= 10000 ? 8 : 10;
    const bonus = await volumeBonusMad(null, nextVolume, tenantId);
    out.push({
      id: person.id,
      name: person.name,
      nextVolume,
      nextRevenue: nextVolume * unit,
      suggestedBonus: bonus.amount,
      suggestedTier: bill.tierLabel,
    });
  }
  return out;
}
