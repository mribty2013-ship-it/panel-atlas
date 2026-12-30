import { getSessionUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return new Response("unauthorized", { status: 401 });
  const { id } = await params;
  const row = (
    await sql<{ receipt_mime: string | null; receipt_bytes: Buffer | null; reseller_id: string; parent_reseller_id: string | null; tenant_id: string | null }>(
      `select c.receipt_mime, c.receipt_bytes, c.reseller_id, r.parent_reseller_id, r.tenant_id
       from credit_requests c join resellers r on r.id = c.reseller_id
       where c.id = $1`,
      [id],
    )
  )[0];
  if (!row?.receipt_bytes || !row.receipt_mime) return new Response("not found", { status: 404 });
  const sameTenant = user.tenantId != null && user.tenantId === row.tenant_id;
  const allowed =
    (user.role === "admin" && !user.isPlatform && sameTenant) ||
    (user.role === "reseller" && user.resellerId != null && user.resellerId === row.reseller_id && sameTenant) ||
    (user.role === "reseller" &&
      user.resellerId != null &&
      row.parent_reseller_id != null &&
      user.resellerId === row.parent_reseller_id &&
      sameTenant);
  if (!allowed) return new Response("forbidden", { status: 403 });
  return new Response(new Uint8Array(row.receipt_bytes), {
    headers: { "content-type": row.receipt_mime, "cache-control": "private, no-store" },
  });
}
