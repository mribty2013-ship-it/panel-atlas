import { sql } from "@/lib/db";
import { getDict } from "@/lib/i18n";
import { refreshExpired } from "@/lib/expiry";
import { getSessionUser } from "@/lib/auth";
import { MacTransferForm } from "@/components/mac-transfer-form";
import { macTransferEnabledForLine, tenantMacTransferOn } from "@/lib/mac-access";
import { transferWindow } from "@/lib/mac-transfer";

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ q?: string; mac?: string }> }) {
  await refreshExpired();
  const user = await getSessionUser();
  const { t } = await getDict();
  const params = await searchParams;
  const q = params.q?.trim() ?? "";
  const macOn = await tenantMacTransferOn(user?.tenantId ?? null);
  const rows = await sql<{
    id: string;
    customer_name: string;
    line_username: string;
    status: string;
    expires_at: string;
    reseller: string;
    device_mac: string | null;
    tenant_id: string | null;
  }>(
    `select s.id, s.customer_name, s.line_username, s.status, s.expires_at::text, u.name as reseller, s.device_mac, s.tenant_id
     from subscriptions s
     join resellers r on r.id = s.reseller_id
     join users u on u.id = r.user_id
     where s.tenant_id = $2
       and ($1 = '' or s.customer_name ilike '%' || $1 || '%' or s.line_username ilike '%' || $1 || '%' or coalesce(s.device_mac, '') ilike '%' || $1 || '%')
     order by s.created_at desc
     limit 40`,
    [q, user?.tenantId],
  );
  const windows = macOn ? await Promise.all(rows.map((row) => transferWindow(row.id, row.tenant_id))) : [];
  const lineMac = macOn ? await Promise.all(rows.map((row) => macTransferEnabledForLine(row.id))) : [];
  return (
    <>
      <h1>{t.accounts}</h1>
      {params.mac && params.mac !== "ok" ? <p className="error">{params.mac}</p> : null}
      {params.mac === "ok" ? <p className="done">Transfert effectué. Le temps restant est conservé.</p> : null}
      <form className="row" method="get">
        <input name="q" defaultValue={q} placeholder={t.search} />
        <button className="btn secondary" type="submit">
          {t.search}
        </button>
      </form>
      <div className="card table-wrap" style={{ marginTop: 12 }}>
        <table>
          <thead>
            <tr>
              <th>{t.name}</th>
              <th>Appareil</th>
              <th>{t.reseller}</th>
              <th>{t.status}</th>
              <th>{t.expiry}</th>
              <th>{t.actions}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.id}>
                <td>{row.customer_name}</td>
                <td>{row.device_mac ?? row.line_username}</td>
                <td>{row.reseller}</td>
                <td>{row.status === "active" ? t.active : row.status === "expired" ? t.expired : t.suspended}</td>
                <td>{row.expires_at.slice(0, 10)}</td>
                <td>
                  <form action="/api/admin/account-status" method="post">
                    <input type="hidden" name="id" value={row.id} />
                    <input type="hidden" name="status" value={row.status === "suspended" ? "active" : "suspended"} />
                    <button className="btn secondary" type="submit">
                      {row.status === "suspended" ? t.reactivate : t.suspend}
                    </button>
                  </form>
                  {lineMac[index] && row.status === "active" ? (
                    <MacTransferForm
                      subscriptionId={row.id}
                      currentMac={row.device_mac}
                      blockedMessage={windows[index]?.blocked ? windows[index].message : null}
                      admin
                    />
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
