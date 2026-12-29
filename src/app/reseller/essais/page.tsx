import { getSessionUser } from "@/lib/auth";
import { getDict } from "@/lib/i18n";
import { sql } from "@/lib/db";
import { sellerStats } from "@/lib/stats";
import { MacScanField } from "@/components/mac-scan-field";
import { platformLabel } from "@/lib/player-label";

export default async function TrialsPage({ searchParams }: { searchParams: Promise<{ error?: string; created?: string }> }) {
  const user = await getSessionUser();
  const { t } = await getDict();
  const params = await searchParams;
  const perf = await sellerStats(user!.resellerId!);
  const plan = (await sql<{ id: string }>("select id from plans where code = 'm1'"))[0];
  const rows = await sql<{
    id: string;
    customer_name: string;
    device_mac: string | null;
    expires_at: string;
    is_trial: boolean;
    platform: string | null;
    app_version: string | null;
  }>(
    `select s.id, s.customer_name, s.device_mac, s.expires_at::text, s.is_trial, d.platform, d.app_version
     from subscriptions s
     left join player_devices d on d.subscription_id = s.id
     where s.reseller_id = $1 and (s.is_trial or s.trial_converted_at is not null)
     order by s.created_at desc limit 30`,
    [user!.resellerId],
  );
  return (
    <>
      <h1>{t.trials}</h1>
      <p className="muted">{t.conversion}: {perf.conversion.toFixed(0)} % ({perf.converted}/{perf.trials})</p>
      {params.error ? <p className="error">{params.error}</p> : null}
      {params.created ? <p className="done">Essai activé sur l&apos;appareil IA Player.</p> : null}
      <form className="card" action="/api/reseller/trial" method="post">
        <p className="muted">L&apos;essai active l&apos;appareil IA Player. Saisissez le MAC et la clé affichés par le lecteur.</p>
        <MacScanField name="mac" />
        <label className="field">Clé appareil<input name="key" required /></label>
        <label className="field">{t.name}<input name="name" required /></label>
        <label className="field">{t.phone}<input name="phone" /></label>
        <button className="btn" type="submit">{t.newTrial}</button>
      </form>
      <div className="card table-wrap" style={{ marginTop: 12 }}>
        <table>
          <thead><tr><th>{t.name}</th><th>Appareil</th><th>{t.expiry}</th><th></th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.customer_name}</td>
                <td>{row.device_mac ?? "MAC en attente"} · {platformLabel(row.platform)} · {row.app_version ?? "—"}</td>
                <td>{row.expires_at.slice(0, 16).replace("T", " ")}</td>
                <td>
                  {row.is_trial && plan ? (
                    <form action="/api/reseller/trial-convert" method="post">
                      <input type="hidden" name="subscriptionId" value={row.id} />
                      <input type="hidden" name="planId" value={plan.id} />
                      <button className="btn" type="submit">{t.convert}</button>
                    </form>
                  ) : t.paidStatus}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
