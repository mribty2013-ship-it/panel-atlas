import { sql } from "./db";
import { getConnector } from "./connectors";

export async function refreshExpired(): Promise<number> {
  const due = await sql<{ id: string; server_line_id: string | null; tenant_id: string | null }>(
    `select id, server_line_id, tenant_id from subscriptions
     where status = 'active' and expires_at < now()`,
  );
  if (due.length === 0) return 0;
  await sql(
    `update subscriptions set status = 'expired'
     where status = 'active' and expires_at < now()`,
  );
  for (const row of due) {
    if (!row.server_line_id) continue;
    const connector = await getConnector(row.tenant_id);
    await connector.setLineEnabled(row.server_line_id, false).catch(() => undefined);
  }
  return due.length;
}
