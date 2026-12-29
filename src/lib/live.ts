import { sql } from "./db";
import { currentPeriod, periodBounds } from "./period";
import { cityPoint } from "./cities";
import { downlineTiersFor, pickTier, tiersFor } from "./billing";

const liveMemo = globalThis as unknown as {
  atlasLive?: Map<string, { at: number; data: LivePayload }>;
};

export type LiveNode = {
  id: string;
  name: string;
  city: string;
  level: string;
  parentId: string | null;
  sales: number;
  active: number;
  alert: string | null;
  x: number;
  y: number;
  href: string;
};

export type LivePayload = {
  moneyMonth: number;
  salesMonth: number;
  ticker: { at: string; kind: string; text: string }[];
  nodes: LiveNode[];
  series: { label: string; value: number }[];
  alerts: { city: string; channel: string; status: string }[];
};

export async function liveSnapshot(input: {
  role: string;
  tenantId: string | null;
  resellerId: string | null;
  adminBase: boolean;
}): Promise<LivePayload> {
  const period = currentPeriod();
  const bounds = periodBounds(period);
  const tenantId = input.tenantId;
  const resellerScope = Boolean(input.role === "reseller" && input.resellerId);
  const memoKey = `${input.role}:${tenantId ?? ""}:${input.resellerId ?? ""}:${input.adminBase ? "admin" : "reseller"}`;
  liveMemo.atlasLive ??= new Map();
  const cached = liveMemo.atlasLive.get(memoKey);
  if (cached && Date.now() - cached.at < 8000) return cached.data;
  const scopeParam = resellerScope ? input.resellerId : tenantId;
  const sellers = await sql<{
    id: string;
    name: string;
    city: string | null;
    level: string | null;
    parent_reseller_id: string | null;
  }>(
    resellerScope
      ? `select r.id, u.name, r.city, r.level, r.parent_reseller_id
         from resellers r join users u on u.id = r.user_id
         where r.id = $1 or r.parent_reseller_id = $1
         order by u.name`
      : `select r.id, u.name, r.city, r.level, r.parent_reseller_id
         from resellers r join users u on u.id = r.user_id
         where r.tenant_id = $1
         order by u.name`,
    [scopeParam],
  );
  const sellerIds = sellers.map((row) => row.id);
  const activeRows = sellerIds.length
    ? await sql<{ reseller_id: string; active: string }>(
        `select reseller_id, count(*)::text as active
         from subscriptions
         where status = 'active' and reseller_id = any($1::uuid[])
         group by reseller_id`,
        [sellerIds],
      )
    : [];
  const salesRows = sellerIds.length
    ? await sql<{ reseller_id: string; sales: string; sales_count: string }>(
        `select reseller_id, coalesce(sum(units), 0)::text as sales, count(*)::text as sales_count
         from sale_events
         where reseller_id = any($1::uuid[])
           and sold_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Casablanca')
           and sold_at < ($3::date::timestamp AT TIME ZONE 'Africa/Casablanca')
         group by reseller_id`,
        [sellerIds, bounds.start, bounds.end],
      )
    : [];
  const activeBy = new Map(activeRows.map((row) => [row.reseller_id, row.active]));
  const salesBy = new Map(salesRows.map((row) => [row.reseller_id, row]));
  const people = sellers.map((seller) => ({
    ...seller,
    active: activeBy.get(seller.id) ?? "0",
    sales: salesBy.get(seller.id)?.sales ?? "0",
    sales_count: salesBy.get(seller.id)?.sales_count ?? "0",
  }));

  const down = tenantId
    ? await sql<{ name: string; status: string }>(
        "select name, status from channels where tenant_id = $1 and status <> 'up'",
        [tenantId],
      )
    : [];
  const beinDown = down.some((row) => /bein/i.test(row.name) && row.status === "down");

  const stacked = new Map<string, number>();
  const nodes: LiveNode[] = people.map((person) => {
    const point = cityPoint(person.city);
    const stackKey = `${point.x}:${point.y}`;
    const stack = stacked.get(stackKey) ?? 0;
    stacked.set(stackKey, stack + 1);
    const casa = (person.city ?? "").toLowerCase().includes("casa");
    return {
      id: person.id,
      name: person.name,
      city: person.city ?? "—",
      level: person.level ?? (person.parent_reseller_id ? "mini" : "grossiste"),
      parentId: person.parent_reseller_id,
      sales: Number(person.sales),
      active: Number(person.active),
      alert: beinDown && casa ? "beIN Sports coupé" : null,
      x: point.x + stack * 2.2,
      y: point.y + (stack % 2 === 0 ? 0 : 1.6),
      href: input.adminBase ? `/admin/resellers/${person.id}` : person.parent_reseller_id ? `/reseller/minis/${person.id}` : "/reseller",
    };
  });

  const tickerRows = sellerIds.length
    ? await sql<{ at: string; kind: string; seller: string; customer: string | null; units: number }>(
        `select e.sold_at::text as at, e.kind, u.name as seller, s.customer_name as customer, e.units
         from sale_events e
         join resellers r on r.id = e.reseller_id
         join users u on u.id = r.user_id
         left join subscriptions s on s.id = e.subscription_id
         where e.reseller_id = any($1::uuid[])
         order by e.sold_at desc limit 14`,
        [sellerIds],
      )
    : [];

  const payments = tenantId
    ? await sql<{ at: string; name: string; amount: string }>(
        resellerScope
          ? `select p.created_at::text as at, u.name, p.amount_mad::text as amount
             from payments p join resellers r on r.id = p.reseller_id join users u on u.id = r.user_id
             where r.id = $1 or r.parent_reseller_id = $1
             order by p.created_at desc limit 6`
          : `select p.created_at::text as at, u.name, p.amount_mad::text as amount
             from payments p join resellers r on r.id = p.reseller_id join users u on u.id = r.user_id
             where r.tenant_id = $1
             order by p.created_at desc limit 6`,
        resellerScope ? [input.resellerId] : [tenantId],
      )
    : [];

  const incidents = tenantId
    ? await sql<{ at: string; reason: string; city: string | null }>(
        resellerScope
          ? `select i.created_at::text as at, i.plain_reason as reason, r.city
             from watch_incidents i
             join resellers r on r.id = i.reseller_id
             where i.status <> 'resolved' and (r.id = $1 or r.parent_reseller_id = $1)
             order by i.created_at desc limit 6`
          : `select i.created_at::text as at, i.plain_reason as reason, r.city
             from watch_incidents i
             join resellers r on r.id = i.reseller_id
             where i.tenant_id = $1 and i.status <> 'resolved'
             order by i.created_at desc limit 6`,
        resellerScope ? [input.resellerId] : [tenantId],
      )
    : [];

  const ticker = [
    ...tickerRows.map((row) => ({
      at: row.at,
      kind: row.kind === "renew" ? "renew" : "sale",
      text: `${row.kind === "renew" ? "Renouvellement" : "Vente"} · ${row.customer ?? row.seller} · ${row.units} mois`,
    })),
    ...payments.map((row) => ({
      at: row.at,
      kind: "pay",
      text: `Paiement · ${row.name} · ${Number(row.amount).toFixed(0)} DH`,
    })),
    ...incidents.map((row) => ({
      at: row.at,
      kind: "alert",
      text: `Alerte · ${row.city ?? "réseau"} · ${row.reason}`,
    })),
  ]
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, 16);

  const roots = people.filter((person) => !person.parent_reseller_id || (resellerScope && person.id === input.resellerId));
  let moneyMonth = 0;
  for (const person of roots) {
    const tree = person.parent_reseller_id
      ? [person]
      : people.filter((row) => row.id === person.id || row.parent_reseller_id === person.id);
    const salesCount = tree.reduce((sum, row) => sum + Number(row.sales_count), 0);
    const units = tree.reduce((sum, row) => sum + Number(row.sales), 0);
    const tiers = person.parent_reseller_id ? await downlineTiersFor(person.id) : await tiersFor(person.id);
    const tier = pickTier(tiers, salesCount);
    moneyMonth += units * Number(tier.unit_price_mad);
  }
  const salesMonth = people.reduce((sum, person) => sum + Number(person.sales), 0);

  const seriesRows = sellerIds.length
    ? await sql<{ day: string; value: string }>(
        `select to_char(sold_at at time zone 'Africa/Casablanca', 'DD') as day, coalesce(sum(units), 0)::text as value
         from sale_events
         where reseller_id = any($1::uuid[])
           and sold_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Casablanca')
           and sold_at < ($3::date::timestamp AT TIME ZONE 'Africa/Casablanca')
         group by 1 order by 1`,
        [sellerIds, bounds.start, bounds.end],
      )
    : [];

  const payload: LivePayload = {
    moneyMonth,
    salesMonth,
    ticker,
    nodes,
    series: fillMonthSeries(seriesRows),
    alerts: down.map((row) => ({ city: beinDown ? "Casablanca" : "Réseau", channel: row.name, status: row.status })),
  };
  liveMemo.atlasLive.set(memoKey, { at: Date.now(), data: payload });
  return payload;
}

function fillMonthSeries(rows: { day: string; value: string }[]): { label: string; value: number }[] {
  const byDay = new Map(rows.map((row) => [row.day, Number(row.value)]));
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Casablanca",
    day: "2-digit",
  }).format(new Date());
  const last = Math.max(Number(today), ...rows.map((row) => Number(row.day)), 1);
  const series = [];
  for (let day = 1; day <= last; day += 1) {
    const label = String(day).padStart(2, "0");
    series.push({ label, value: byDay.get(label) ?? 0 });
  }
  return series;
}

export function landingSnapshot(): LivePayload {
  const demo = [
    ["Casablanca", "Grossiste Casa", 11382, 4200],
    ["Rabat", "Grossiste Rabat", 3802, 1600],
    ["Fès", "Grossiste Fès", 20400, 5100],
    ["Tanger", "Grossiste Nord", 35005, 9000],
    ["Marrakech", "Mini Marrakech", 2100, 800],
    ["Oujda", "Mini Oujda", 980, 340],
    ["Paris", "Relais Paris", 420, 160],
  ] as const;
  return {
    moneyMonth: 486200,
    salesMonth: 73669,
    ticker: [
      { at: "", kind: "sale", text: "Vente · Casablanca · 1 mois" },
      { at: "", kind: "alert", text: "Alerte · Casablanca · beIN Sports 1 coupé" },
      { at: "", kind: "renew", text: "Renouvellement · Rabat · 3 mois" },
      { at: "", kind: "pay", text: "Paiement · Fès · 12 000 DH" },
    ],
    nodes: demo.map(([city, name, sales, active], index) => {
      const point = cityPoint(city);
      return {
        id: String(index),
        name,
        city,
        level: name.startsWith("Mini") ? "mini" : "grossiste",
        parentId: null,
        sales,
        active,
        alert: city === "Casablanca" ? "beIN Sports coupé" : null,
        x: point.x,
        y: point.y,
        href: "/connexion",
      };
    }),
    series: [12, 18, 9, 22, 30, 16, 28, 35, 24, 40].map((value, index) => ({ label: String(index + 1), value })),
    alerts: [{ city: "Casablanca", channel: "beIN Sports 1", status: "down" }],
  };
}
