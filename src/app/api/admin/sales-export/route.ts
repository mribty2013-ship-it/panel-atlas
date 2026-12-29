import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { currentPeriod } from "@/lib/period";
import { tenantAdmin } from "@/lib/tenant-scope";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!tenantAdmin(user)) return new Response("unauthorized", { status: 401 });
  const url = new URL(request.url);
  const month = url.searchParams.get("mois") || currentPeriod();
  const day = url.searchParams.get("jour") || "";
  const grossiste = url.searchParams.get("grossiste") || "";
  const mini = url.searchParams.get("mini") || "";
  const q = url.searchParams.get("q") || "";
  const rows = await sql<{ sold_at: string; kind: string; units: number; customer: string | null; line: string | null; seller: string; parent: string | null }>(
    `select e.sold_at::text, e.kind, e.units, s.customer_name as customer, coalesce(s.device_mac, s.line_username) as line, u.name as seller, p.name as parent
     from sale_events e
     join resellers r on r.id = e.reseller_id
     join users u on u.id = r.user_id
     left join resellers pr on pr.id = r.parent_reseller_id
     left join users p on p.id = pr.user_id
     left join subscriptions s on s.id = e.subscription_id
     where r.tenant_id = $1
       and to_char(e.sold_at at time zone 'Africa/Casablanca', 'YYYY-MM') = $2
       and ($3 = '' or (e.sold_at at time zone 'Africa/Casablanca')::date = $3::date)
       and ($4 = '' or r.id::text = $4 or r.parent_reseller_id::text = $4)
       and ($5 = '' or r.id::text = $5)
       and ($6 = '' or coalesce(s.customer_name, '') ilike '%' || $6 || '%' or coalesce(s.line_username, '') ilike '%' || $6 || '%' or coalesce(s.device_mac, '') ilike '%' || $6 || '%')
     order by e.sold_at desc
     limit 20000`,
    [user.tenantId, month, day, grossiste, mini, q],
  );
  const csv = "\uFEFF" + ["date,grossiste,vendeur,client,appareil,type,mois", ...rows.map((row) =>
    [row.sold_at, row.parent ?? row.seller, row.seller, row.customer ?? "", row.line ?? "", row.kind, String(row.units)]
      .map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","),
  )].join("\n");
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="ventes-${month}.csv"` },
  });
}
