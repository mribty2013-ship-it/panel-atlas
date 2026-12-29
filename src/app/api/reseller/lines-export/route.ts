import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user?.resellerId) return new Response("unauthorized", { status: 401 });
  const rows = await sql<{ customer_name: string; device_mac: string | null; line_username: string; status: string; expires_at: string; max_connections: number }>(
    `select customer_name, device_mac, line_username, status, expires_at::text, max_connections
     from subscriptions
     where reseller_id = $1 or reseller_id in (select id from resellers where parent_reseller_id = $1)
     order by customer_name
     limit 5000`,
    [user.resellerId],
  );
  const csv = "\uFEFF" + ["client,appareil,statut,expiration,connexions", ...rows.map((row) =>
    [row.customer_name, row.device_mac ?? row.line_username, row.status, row.expires_at.slice(0, 10), String(row.max_connections)]
      .map((cell) => `"${cell.replace(/"/g, '""')}"`).join(","),
  )].join("\n");
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=\"lignes.csv\"" },
  });
}
